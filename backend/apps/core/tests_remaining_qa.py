from decimal import Decimal
from django.test import TestCase
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.businesses.models import Business, Branch
from apps.cashier.models import CashRegister, CashShift, CashMovement
from apps.cashier.services import close_shift
from apps.catalog.models import Product
from apps.orders.models import Order, OrderItem
from apps.inventory.models import InventoryItem
from apps.production.models import ProductionFormula, ProductionFormulaItem, ProductionBatch

class RemainingQaTests(TestCase):
    def setUp(self):
        self.business=Business.objects.create(name='QA')
        self.branch=Branch.objects.create(business=self.business,name='QA')
        self.owner=User.objects.create_user(username='qa-owner',business=self.business,branch=self.branch,role='OWNER')
        self.client=APIClient();self.client.force_authenticate(self.owner)

    def test_open_shift_api_computes_live_cash_from_all_cash_movement_types(self):
        register=CashRegister.objects.create(branch=self.branch,name='QA')
        shift=CashShift.objects.create(register=register,opening_balance=1000)
        for kind,amount in [('SALE',500),('CASH_IN',200),('REFUND',50),('CASH_OUT',20),('EXPENSE',30),('SUPPLIER_PAYMENT',100)]:
            CashMovement.objects.create(shift=shift,movement_type=kind,amount=amount)
        response=self.client.get(f'/api/v1/cash-shifts/{shift.id}/')
        self.assertEqual(response.status_code,200)
        self.assertEqual(Decimal(str(response.data['expected_cash'])),Decimal(1500))
        shift.refresh_from_db();self.assertTrue(shift.is_open);self.assertEqual(shift.expected_cash,0)
        close_shift(shift,1500)
        response=self.client.get(f'/api/v1/cash-shifts/{shift.id}/')
        self.assertEqual(Decimal(str(response.data['expected_cash'])),Decimal(1500))
        self.assertEqual(Decimal(str(response.data['difference'])),0)

    def test_open_shift_without_movements_includes_opening_balance(self):
        shift=CashShift.objects.create(register=CashRegister.objects.create(branch=self.branch,name='QA'),opening_balance=700)
        response=self.client.get('/api/v1/cash-shifts/')
        self.assertEqual(response.status_code,200)
        self.assertEqual(Decimal(str(response.data[0]['expected_cash'])),700)

    def test_closed_shift_retains_its_recorded_snapshot(self):
        shift=CashShift.objects.create(register=CashRegister.objects.create(branch=self.branch,name='QA'),is_open=False,opening_balance=700,expected_cash=650)
        response=self.client.get(f'/api/v1/cash-shifts/{shift.id}/')
        self.assertEqual(Decimal(str(response.data['expected_cash'])),650)

    def transfer_fixture(self):
        product=Product.objects.create(branch=self.branch,name='QA',price=1000)
        src=Order.objects.create(branch=self.branch,order_number=1,subtotal=1000,grand_total=1000)
        dst=Order.objects.create(branch=self.branch,order_number=2,subtotal=1000,discount_total=100,discount_reason='QA ten percent',grand_total=900)
        item=OrderItem.objects.create(order=src,product=product,product_name='QA',quantity=1,unit_price=1000,line_total=1000)
        OrderItem.objects.create(order=dst,product=product,product_name='QA',quantity=1,unit_price=1000,line_total=1000)
        return src,dst,item

    def test_discounted_transfer_requires_explicit_confirmation_and_keeps_orders_unchanged(self):
        src,dst,item=self.transfer_fixture()
        response=self.client.post(f'/api/v1/orders/{src.id}/transfer-items/',{'destination_order':dst.id,'lines':[{'order_item':item.id,'quantity':1}]},format='json')
        self.assertEqual(response.status_code,409,response.content)
        item.refresh_from_db();dst.refresh_from_db()
        self.assertEqual(item.order_id,src.id);self.assertEqual(dst.discount_total,100);self.assertEqual(dst.grand_total,900)

    def test_source_discount_also_requires_confirmation(self):
        src,dst,item=self.transfer_fixture()
        src.discount_total=100;src.grand_total=900;src.save()
        dst.discount_total=0;dst.grand_total=1000;dst.save()
        response=self.client.post(f'/api/v1/orders/{src.id}/transfer-items/',{'destination_order':dst.id,'lines':[{'order_item':item.id,'quantity':1}]},format='json')
        self.assertEqual(response.status_code,409,response.content)
        src.refresh_from_db();item.refresh_from_db()
        self.assertEqual(src.discount_total,100);self.assertEqual(item.order_id,src.id)

    def test_confirmed_discount_reset_recalculates_orders(self):
        src,dst,item=self.transfer_fixture()
        response=self.client.post(f'/api/v1/orders/{src.id}/transfer-items/',{'destination_order':dst.id,'confirm_discount_reset':True,'lines':[{'order_item':item.id,'quantity':1}]},format='json')
        self.assertEqual(response.status_code,200,response.content)
        dst.refresh_from_db();self.assertEqual(dst.discount_total,0);self.assertEqual(dst.grand_total,2000)

    def test_string_false_does_not_confirm_discount_reset(self):
        src,dst,item=self.transfer_fixture()
        response=self.client.post(f'/api/v1/orders/{src.id}/transfer-items/',{'destination_order':dst.id,'confirm_discount_reset':'false','lines':[{'order_item':item.id,'quantity':1}]},format='json')
        self.assertEqual(response.status_code,409)

    def test_production_shortage_returns_domain_code_and_rolls_back(self):
        item=InventoryItem.objects.create(branch=self.branch,name='QA-Flour',current_stock=100)
        output=InventoryItem.objects.create(branch=self.branch,name='QA-Cake')
        formula=ProductionFormula.objects.create(branch=self.branch,name='QA',output_item=output,output_quantity=1)
        first=InventoryItem.objects.create(branch=self.branch,name='QA-First',current_stock=50,average_cost=2)
        ProductionFormulaItem.objects.create(formula=formula,inventory_item=first,quantity=1)
        ProductionFormulaItem.objects.create(formula=formula,inventory_item=item,quantity=10)
        batch=ProductionBatch.objects.create(branch=self.branch,formula=formula,multiplier=20)
        response=self.client.post(f'/api/v1/production-batches/{batch.id}/post_batch/',{},format='json')
        self.assertEqual(response.status_code,409,response.content)
        self.assertEqual(response.data['code'],'production_stock_shortage')
        self.assertEqual(response.data['item_name'],'QA-Flour')
        self.assertEqual(Decimal(response.data['required']),200);self.assertEqual(Decimal(response.data['available']),100)
        item.refresh_from_db();output.refresh_from_db();batch.refresh_from_db()
        self.assertEqual(item.current_stock,100);self.assertEqual(output.current_stock,0);self.assertEqual(batch.status,'DRAFT')
        first.refresh_from_db();self.assertEqual(first.current_stock,50)
        self.assertFalse(first.movements.exists())

    def test_cashier_manual_discount_has_explicit_manager_required_code(self):
        cashier=User.objects.create_user(username='qa-cashier',business=self.business,branch=self.branch,role='CASHIER')
        self.client.force_authenticate(cashier)
        product=Product.objects.create(branch=self.branch,name='QA',price=1000)
        response=self.client.post('/api/v1/checkout/preview/',{'branch':self.branch.id,'items':[{'product':product.id,'quantity':1}],'manual_discount':{'percent':10}},format='json')
        self.assertEqual(response.status_code,403,response.content)
        self.assertEqual(response.data['code'],'manager_approval_required')

    def test_sales_report_rejects_reversed_dates(self):
        response=self.client.get('/api/v1/reports/sales/',{'branch':self.branch.id,'start':'2026-11-29','end':'2026-11-01'})
        self.assertEqual(response.status_code,400,response.content)

    def test_sales_report_rejects_malformed_date(self):
        response=self.client.get('/api/v1/reports/sales/',{'branch':self.branch.id,'start':'not-a-date'})
        self.assertEqual(response.status_code,400,response.content)

    def test_same_day_report_is_valid(self):
        response=self.client.get('/api/v1/reports/sales/',{'branch':self.branch.id,'start':'2026-11-29','end':'2026-11-29'})
        self.assertEqual(response.status_code,200,response.content)
