from django.test import TestCase
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.businesses.models import Business, Branch
from apps.catalog.models import Product

class ProductPriceQaTests(TestCase):
    def setUp(self):
        business=Business.objects.create(name='QA')
        self.branch=Branch.objects.create(business=business,name='Main')
        owner=User.objects.create_user(username='qa-owner',business=business,branch=self.branch,role='OWNER')
        self.client=APIClient();self.client.force_authenticate(owner)

    def test_negative_product_price_rejected_on_create(self):
        response=self.client.post('/api/v1/products/',{'branch':self.branch.pk,'name':'QA','price':-1},format='json')
        self.assertEqual(response.status_code,400)
        self.assertFalse(Product.objects.exists())

    def test_negative_product_price_rejected_on_patch(self):
        product=Product.objects.create(branch=self.branch,name='QA',price=1000)
        response=self.client.patch(f'/api/v1/products/{product.pk}/',{'price':-1},format='json')
        self.assertEqual(response.status_code,400)
        product.refresh_from_db();self.assertEqual(product.price,1000)

    def test_zero_product_price_remains_valid(self):
        response=self.client.post('/api/v1/products/',{'branch':self.branch.pk,'name':'QA','price':0},format='json')
        self.assertEqual(response.status_code,201)
