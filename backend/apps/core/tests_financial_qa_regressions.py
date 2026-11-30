from decimal import Decimal
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.accounting.models import BankAccount
from apps.businesses.models import Business, Branch
from apps.cashier.models import CashRegister, CashShift, DailyClosing
from apps.cashier.services import close_business_day
from apps.catalog.models import Product
from apps.orders.models import ApprovalRequest
from apps.orders.services import checkout_order


class FinancialQaRegressionTests(TestCase):
    def setUp(self):
        business = Business.objects.create(name="QA financial")
        self.branch = Branch.objects.create(business=business, name="Main")
        foreign = Business.objects.create(name="Foreign")
        self.foreign_branch = Branch.objects.create(business=foreign, name="Foreign")
        self.owner = User.objects.create_user(username="owner", business=business, branch=self.branch, role="OWNER")
        self.manager = User.objects.create_user(username="manager", business=business, branch=self.branch, role="MANAGER")
        self.cashier = User.objects.create_user(username="cashier", business=business, branch=self.branch, role="CASHIER")
        self.client = APIClient()
        self.client.force_authenticate(self.owner)

    def test_bank_account_list_excludes_other_business(self):
        own = BankAccount.objects.create(branch=self.branch, title="Own")
        BankAccount.objects.create(branch=self.foreign_branch, title="Foreign")
        response = self.client.get("/api/v1/bank-accounts/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data], [own.pk])

    def test_bank_account_create_and_deactivate(self):
        response = self.client.post("/api/v1/bank-accounts/", {"branch": self.branch.pk, "title": "QA terminal", "identifier_last4": "1234"}, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        response = self.client.patch(f"/api/v1/bank-accounts/{response.data['id']}/", {"is_active": False}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(BankAccount.objects.get(title="QA terminal").is_active)

    def test_bank_account_cannot_be_created_for_foreign_business(self):
        response = self.client.post("/api/v1/bank-accounts/", {"branch": self.foreign_branch.pk, "title": "Forbidden"}, format="json")
        self.assertIn(response.status_code, (400, 403))
        self.assertFalse(BankAccount.objects.filter(title="Forbidden").exists())

    def test_cashier_can_read_accounts_but_cannot_write_them(self):
        own = BankAccount.objects.create(branch=self.branch, title="Own")
        self.client.force_authenticate(self.cashier)
        response = self.client.get("/api/v1/bank-accounts/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data], [own.pk])
        response = self.client.post("/api/v1/bank-accounts/", {"branch": self.branch.pk, "title": "Forbidden"}, format="json")
        self.assertEqual(response.status_code, 403)

    def test_expense_preserves_selected_bank_account(self):
        account = BankAccount.objects.create(branch=self.branch, title="QA account")
        response = self.client.post("/api/v1/expenses/", {"branch": self.branch.pk, "title": "QA expense", "amount": 100, "occurred_at": timezone.now().isoformat(), "payment_method": "POS", "bank_account": account.pk}, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.data["bank_account"], account.pk)

    def test_expense_rejects_foreign_bank_account(self):
        account = BankAccount.objects.create(branch=self.foreign_branch, title="Foreign")
        response = self.client.post("/api/v1/expenses/", {"branch": self.branch.pk, "title": "Forbidden", "amount": 100, "occurred_at": timezone.now().isoformat(), "payment_method": "POS", "bank_account": account.pk}, format="json")
        self.assertEqual(response.status_code, 400)

    def test_invalid_discount_request_is_rejected_before_persistence(self):
        product = Product.objects.create(branch=self.branch, name="QA", price=1000)
        order = checkout_order(branch=self.branch, items=[{"product": product, "quantity": 1}], order_type="TAKEAWAY", defer_payment=True)
        self.client.force_authenticate(self.cashier)
        for percent in ("150", "-1", "NaN", "abc"):
            with self.subTest(percent=percent):
                response = self.client.post("/api/v1/approvals/request/", {"order": order.pk, "request_type": "DISCOUNT", "percent": percent}, format="json")
                self.assertEqual(response.status_code, 400)
        self.assertFalse(ApprovalRequest.objects.exists())

    def test_legacy_invalid_approval_returns_400_without_mutation(self):
        product = Product.objects.create(branch=self.branch, name="QA", price=1000)
        order = checkout_order(branch=self.branch, items=[{"product": product, "quantity": 1}], order_type="TAKEAWAY", defer_payment=True)
        request = ApprovalRequest.objects.create(order=order, requested_by=self.cashier, request_type="DISCOUNT", percent=150)
        self.client.force_authenticate(self.manager)
        self.client.raise_request_exception = False
        response = self.client.post(f"/api/v1/approval-requests/{request.pk}/approve/", {}, format="json")
        self.assertEqual(response.status_code, 400)
        order.refresh_from_db(); request.refresh_from_db()
        self.assertEqual(order.grand_total, Decimal("1000"))
        self.assertEqual(request.status, "PENDING")

    def test_valid_approval_still_applies_discount(self):
        product = Product.objects.create(branch=self.branch, name="QA", price=1000)
        order = checkout_order(branch=self.branch, items=[{"product": product, "quantity": 1}], order_type="TAKEAWAY", defer_payment=True)
        self.client.force_authenticate(self.cashier)
        response = self.client.post("/api/v1/approvals/request/", {"order": order.pk, "request_type": "DISCOUNT", "percent": 10}, format="json")
        self.assertEqual(response.status_code, 201)
        self.client.force_authenticate(self.manager)
        response = self.client.post(f"/api/v1/approval-requests/{response.data['id']}/approve/", {}, format="json")
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.grand_total, Decimal("900"))

    def test_invalid_daily_cash_does_not_close_shift_or_day(self):
        register = CashRegister.objects.create(branch=self.branch, name="QA")
        shift = CashShift.objects.create(register=register, cashier=self.owner)
        for value in ("-1", "1.5", "NaN", "Infinity", "abc"):
            with self.subTest(value=value):
                self.client.raise_request_exception = False
                response = self.client.post("/api/v1/daily-close/", {"branch": self.branch.pk, "counted_cash": value}, format="json")
                self.assertEqual(response.status_code, 400)
                self.assertFalse(DailyClosing.objects.exists())
                shift.refresh_from_db()
                self.assertTrue(shift.is_open)

    def test_daily_close_service_rejects_negative_before_writing(self):
        with self.assertRaises(ValueError):
            close_business_day(branch=self.branch, business_date=timezone.localdate(), counted_cash="-1", user=self.owner)
        self.assertFalse(DailyClosing.objects.exists())

    def test_daily_close_accepts_persian_zero_and_rejects_duplicate(self):
        body = {"branch": self.branch.pk, "counted_cash": "۰"}
        response = self.client.post("/api/v1/daily-close/", body, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(DailyClosing.objects.get().counted_cash, Decimal("0"))
        response = self.client.post("/api/v1/daily-close/", body, format="json")
        self.assertEqual(response.status_code, 409)
