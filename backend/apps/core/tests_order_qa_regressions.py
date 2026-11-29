from datetime import timedelta
from decimal import Decimal
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.businesses.models import Business, Branch
from apps.catalog.models import Product
from apps.inventory.models import InventoryItem, RecipeItem
from apps.kitchen.models import PreparationStation, KitchenTicket
from apps.loyalty.models import LoyaltyCampaign
from apps.orders.models import Order
from apps.orders.services import checkout_order
from apps.payments.services import create_item_splits, settle_bill_split
from apps.reports.services import profit_report
from apps.reports.food_cost import food_cost_report


class OrderQaRegressionTests(TestCase):
    def setUp(self):
        business = Business.objects.create(name="QA")
        self.branch = Branch.objects.create(business=business, name="Main")
        self.owner = User.objects.create_user(username="owner", business=business, branch=self.branch, role="OWNER")
        self.client = APIClient()
        self.client.force_authenticate(self.owner)

    def test_zero_historical_cost_stays_zero_after_recipe_is_added(self):
        product = Product.objects.create(branch=self.branch, name="QA", price=1000)
        order = checkout_order(branch=self.branch, items=[{"product": product, "quantity": 1}], order_type="TAKEAWAY", payments=[{"method": "POS", "amount": 1000}])
        self.assertEqual(order.items.get().unit_cost_snapshot, Decimal("0"))
        material = InventoryItem.objects.create(branch=self.branch, name="New recipe", average_cost=100, current_stock=100)
        RecipeItem.objects.create(product=product, inventory_item=material, quantity=3)
        self.assertEqual(profit_report(self.branch)["cogs"], Decimal("0"))
        self.assertEqual(food_cost_report(self.branch)["theoretical_consumption_cost"], Decimal("0"))

    def test_nonzero_historical_cost_stays_fixed_after_recipe_edit(self):
        product = Product.objects.create(branch=self.branch, name="QA", price=1000)
        material = InventoryItem.objects.create(branch=self.branch, name="Recipe", average_cost=10, current_stock=100)
        recipe = RecipeItem.objects.create(product=product, inventory_item=material, quantity=2)
        checkout_order(branch=self.branch, items=[{"product": product, "quantity": 1}], order_type="TAKEAWAY", payments=[{"method": "POS", "amount": 1000}])
        recipe.quantity = 5; recipe.save()
        material.average_cost = 20; material.save()
        self.assertEqual(profit_report(self.branch)["cogs"], Decimal("20"))
        self.assertEqual(food_cost_report(self.branch)["theoretical_consumption_cost"], Decimal("20"))

    def campaign(self):
        now = timezone.now()
        return {"branch": self.branch.pk, "name": "QA", "starts_at": now.isoformat(), "ends_at": (now+timedelta(days=1)).isoformat()}

    def test_campaign_reverse_dates_rejected_on_create(self):
        data = self.campaign()
        data["starts_at"], data["ends_at"] = data["ends_at"], data["starts_at"]
        response = self.client.post("/api/v1/loyalty-campaigns/", data, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertFalse(LoyaltyCampaign.objects.exists())

    def test_campaign_reverse_dates_rejected_on_partial_update(self):
        data = self.campaign()
        response = self.client.post("/api/v1/loyalty-campaigns/", data, format="json")
        self.assertEqual(response.status_code, 201)
        campaign = LoyaltyCampaign.objects.get(pk=response.data["id"])
        original = campaign.starts_at
        response = self.client.patch(f"/api/v1/loyalty-campaigns/{campaign.pk}/", {"starts_at": (campaign.ends_at+timedelta(days=1)).isoformat()}, format="json")
        self.assertEqual(response.status_code, 400)
        campaign.refresh_from_db()
        self.assertEqual(campaign.starts_at, original)

    def kitchen_order(self, stations=1):
        products = []
        for i in range(stations):
            station = PreparationStation.objects.create(branch=self.branch, name=f"Station {i}", code=f"QA{i}")
            products.append(Product.objects.create(branch=self.branch, name=f"Product {i}", price=1000, preparation_station=station))
        return checkout_order(branch=self.branch, items=[{"product": p, "quantity": 1} for p in products], order_type="TAKEAWAY", defer_payment=True)

    def test_done_plus_ready_marks_whole_order_ready(self):
        order = self.kitchen_order(2)
        first, second = list(order.kitchen_tickets.order_by("id"))
        first.status = KitchenTicket.Status.READY; first.save()
        self.assertEqual(self.client.post(f"/api/v1/kitchen-tickets/{first.pk}/done/").status_code, 200)
        order.refresh_from_db(); self.assertEqual(order.status, Order.Status.CONFIRMED)
        self.assertEqual(self.client.post(f"/api/v1/kitchen-tickets/{second.pk}/ready/").status_code, 200)
        order.refresh_from_db(); self.assertEqual(order.status, Order.Status.READY)

    def hand_over(self, order):
        ticket = order.kitchen_tickets.get()
        ticket.status = KitchenTicket.Status.READY; ticket.save()
        self.assertEqual(self.client.post(f"/api/v1/kitchen-tickets/{ticket.pk}/done/").status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.READY)

    def test_payment_after_handover_completes_order(self):
        order = self.kitchen_order()
        self.hand_over(order)
        response = self.client.post(f"/api/v1/orders/{order.pk}/settle/", {"payments": [{"method": "POS", "amount": 1000}]}, format="json")
        self.assertEqual(response.status_code, 201)
        order.refresh_from_db()
        self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
        self.assertEqual(order.status, Order.Status.COMPLETED)

    def test_split_payment_after_handover_completes_order(self):
        order = self.kitchen_order()
        self.hand_over(order)
        item = order.items.get()
        split = create_item_splits(order, [{"lines": [{"order_item": item.pk, "quantity": 1}]}])[0]
        settle_bill_split(split, payments=[{"method": "POS", "amount": 1000}], user=self.owner)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.COMPLETED)

    def test_payment_does_not_complete_unfinished_kitchen(self):
        order = self.kitchen_order()
        response = self.client.post(f"/api/v1/orders/{order.pk}/settle/", {"payments": [{"method": "POS", "amount": 1000}]}, format="json")
        self.assertEqual(response.status_code, 201)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CONFIRMED)
