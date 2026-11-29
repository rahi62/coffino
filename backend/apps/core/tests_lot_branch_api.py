from django.test import TestCase
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.businesses.models import Business, Branch
from apps.inventory.models import InventoryItem, InventoryLot


class LotBranchApiTests(TestCase):
    def test_lot_list_includes_its_branch_without_cross_tenant_data(self):
        business = Business.objects.create(name='QA')
        branch = Branch.objects.create(business=business, name='QA')
        foreign = Branch.objects.create(business=Business.objects.create(name='Foreign'), name='Foreign')
        for br in (branch, foreign):
            item = InventoryItem.objects.create(branch=br, name='QA', lot_tracked=True)
            InventoryLot.objects.create(item=item, lot_number='QA', quantity_received=1, quantity_remaining=1, unit_cost=0)
        user = User.objects.create_user(username='qa-owner', business=business, role='OWNER')
        client = APIClient()
        client.force_authenticate(user)
        response = client.get('/api/v1/inventory-lots/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertIn('branch', response.data[0])
        self.assertEqual(response.data[0]['branch'], branch.pk)
