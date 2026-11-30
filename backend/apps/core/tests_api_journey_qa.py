"""Isolated Django API integration journeys. No production requests or external providers."""
from decimal import Decimal
from unittest.mock import patch
from django.test import TestCase, override_settings
from django.core.cache import cache
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.businesses.models import Business, Branch, BusinessModule
from apps.dining.models import Hall, Table
from apps.catalog.models import Product
from apps.kitchen.models import PreparationStation, KitchenTicket
from apps.cashier.models import CashRegister, CashShift, CashMovement
from apps.accounting.models import FiscalSettings
from apps.orders.models import Order

@override_settings(PARSGREEN_OTP_ENABLED=False, EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class ApiJourneyQa(TestCase):
    def setUp(self):
        cache.clear()
        self.business=Business.objects.create(name='Isolated QA journey',deployment_type='SAAS')
        self.branch=Branch.objects.create(business=self.business,name='QA branch')
        for key in ['SMS','PAGER','NOTIFICATIONS','PAYMENT_GATEWAY']:
            BusinessModule.objects.create(business=self.business,key=key,enabled=False)
        self.clients={}
        for role in ['OWNER','MANAGER','CASHIER','KITCHEN']:
            username='isolated-qa-'+role.lower()
            User.objects.create_user(username=username,password='Synthetic-QA-Local-63917',business=self.business,branch=self.branch,role=role)
            client=APIClient()
            response=client.post('/api/token/',{'username':username,'password':'Synthetic-QA-Local-63917'},format='json')
            self.assertEqual(response.status_code,200,response.content)
            client.credentials(HTTP_AUTHORIZATION='Bearer '+response.data['access'])
            self.clients[role]=client
        self.table=Table.objects.create(hall=Hall.objects.create(branch=self.branch,name='QA Hall'),number='QA-A',capacity=4)
        station=PreparationStation.objects.create(branch=self.branch,name='QA kitchen',code='QA')
        self.product=Product.objects.create(branch=self.branch,name='QA product',price=1000,preparation_station=station)
        self.register=CashRegister.objects.create(branch=self.branch,name='QA register')
        FiscalSettings.objects.create(branch=self.branch,tax_enabled=True,tax_rate=10,service_charge_enabled=True,service_charge_rate=5,service_charge_order_types=['DINE_IN'])
        self.ready_mock=patch('apps.notifications.services.enqueue_order_ready').start()
        self.addCleanup(patch.stopall)

    def request(self,role,method,path,data=None,expected=200,**headers):
        client=self.clients[role]
        response=getattr(client,method.lower())(path,**({'data':data,'format':'json'} if data is not None else {}),**headers)
        self.assertEqual(response.status_code,expected,response.content)
        return response.data

    def open_shift(self):
        return self.request('CASHIER','POST','/api/v1/cash-shifts/',{'register':self.register.pk,'opening_balance':'0','is_open':True},expected=201)

    def checkout(self,quantity=1,key=None):
        headers={'HTTP_IDEMPOTENCY_KEY':key} if key else {}
        return self.request('CASHIER','POST','/api/v1/checkout/',{'branch':self.branch.pk,'items':[{'product':self.product.pk,'quantity':quantity}],'order_type':'DINE_IN','table':self.table.pk,'defer_payment':True,'payments':None},expected=201,**headers)

    def handover(self,order_id):
        rows=self.request('KITCHEN','GET','/api/v1/kitchen-tickets/')
        tickets=[row for row in rows if row['order']==order_id]
        self.assertEqual(len(tickets),1)
        ticket=tickets[0]['id']
        for action in ['preparing','ready','done']:
            self.request('KITCHEN','POST',f'/api/v1/kitchen-tickets/{ticket}/{action}/',{})
        self.assertEqual(KitchenTicket.objects.get(pk=ticket).status,'DONE')

    def assert_complete_and_close(self,order_id):
        detail=self.request('CASHIER','GET',f'/api/v1/orders/{order_id}/')
        self.assertEqual(detail['status'],'COMPLETED');self.assertEqual(detail['payment_status'],'PAID')
        self.request('MANAGER','POST',f'/api/v1/tables/{self.table.pk}/close_session/',{})
        self.table.refresh_from_db();self.assertEqual(self.table.status,'FREE')
        self.assertFalse(self.table.sessions.filter(is_open=True).exists())

    def test_cash_after_handover_closes_table_and_reconciles_receipt_report_shift(self):
        shift=self.open_shift()
        preview=self.request('CASHIER','POST','/api/v1/checkout/preview/',{'branch':self.branch.pk,'items':[{'product':self.product.pk,'quantity':1}],'order_type':'DINE_IN'})
        self.assertEqual(Decimal(str(preview['service_charge_total'])),50)
        self.assertEqual(Decimal(str(preview['tax_total'])),105)
        self.assertEqual(Decimal(str(preview['grand_total'])),1155)
        order=self.checkout();self.handover(order['id'])
        self.request('MANAGER','POST',f'/api/v1/tables/{self.table.pk}/close_session/',{},expected=409)
        self.request('CASHIER','POST',f"/api/v1/orders/{order['id']}/settle/",{'payments':[{'method':'CASH','amount':'1155','tendered_amount':'1200'}]},expected=201)
        self.assert_complete_and_close(order['id'])
        receipt=self.request('CASHIER','GET',f"/api/v1/orders/{order['id']}/receipt-payload/")
        self.assertEqual(Decimal(receipt['tax_total']),105);self.assertEqual(Decimal(receipt['service_charge_total']),50)
        self.assertEqual(Decimal(receipt['grand_total']),1155);self.assertEqual(Decimal(receipt['payments'][0]['change']),45)
        current=self.request('CASHIER','GET',f"/api/v1/cash-shifts/{shift['id']}/")
        self.assertEqual(Decimal(str(current['expected_cash'])),1155)
        self.request('CASHIER','POST',f"/api/v1/cash-shifts/{shift['id']}/close/",{'actual_cash':'1155'})
        current=self.request('CASHIER','GET',f"/api/v1/cash-shifts/{shift['id']}/")
        self.assertFalse(current['is_open']);self.assertEqual(Decimal(str(current['difference'])),0)
        report=self.request('MANAGER','GET',f'/api/v1/reports/sales/?branch={self.branch.pk}')
        self.assertEqual(report['summary']['orders'],1);self.assertEqual(Decimal(str(report['summary']['gross_sales'])),1155)

    def test_item_split_after_handover_reconciles_cash_pos_and_completes_table(self):
        shift=self.open_shift();order=self.checkout(2);self.handover(order['id'])
        item=Order.objects.get(pk=order['id']).items.get()
        splits=self.request('CASHIER','POST',f"/api/v1/orders/{order['id']}/bill-splits/",{'groups':[{'lines':[{'order_item':item.pk,'quantity':1}]},{'lines':[{'order_item':item.pk,'quantity':1}]}]},expected=201)
        self.assertEqual(len(splits),2)
        for split,method in zip(splits,['CASH','POS']):
            self.request('CASHIER','POST',f"/api/v1/bill-splits/{split['id']}/settle/",{'payments':[{'method':method,'amount':'1155'}]},expected=201)
        self.assert_complete_and_close(order['id'])
        current=self.request('CASHIER','GET',f"/api/v1/cash-shifts/{shift['id']}/")
        self.assertEqual(Decimal(str(current['expected_cash'])),1155)
        self.assertEqual(CashMovement.objects.filter(shift_id=shift['id']).count(),1)

    def test_role_denials_and_tenant_scope_are_enforced_with_real_jwt_auth(self):
        self.request('CASHIER','POST','/api/v1/cash-registers/',{'branch':self.branch.pk,'name':'Not allowed'},expected=403)
        self.request('CASHIER','GET','/api/v1/kitchen-tickets/',expected=403)
        self.request('KITCHEN','POST','/api/v1/checkout/',{'branch':self.branch.pk,'items':[]},expected=403)
        other=Business.objects.create(name='Foreign QA');branch=Branch.objects.create(business=other,name='Foreign')
        foreign=Order.objects.create(branch=branch,order_number=1,grand_total=999)
        response=self.clients['MANAGER'].get(f'/api/v1/orders/{foreign.pk}/')
        self.assertIn(response.status_code,[403,404])
        own=self.request('MANAGER','GET','/api/v1/orders/')
        self.assertNotIn(foreign.pk,[row['id'] for row in own])

    def test_checkout_retry_is_idempotent_through_endpoint(self):
        first=self.checkout(key='isolated-qa-retry')
        second=self.checkout(key='isolated-qa-retry')
        self.assertEqual(first['id'],second['id'])
        self.assertEqual(Order.objects.filter(branch=self.branch).count(),1)
        self.assertEqual(KitchenTicket.objects.filter(order_id=first['id']).count(),1)
        self.assertEqual(self.table.sessions.filter(is_open=True).count(),1)

    def test_short_payment_keeps_order_unpaid_and_table_open(self):
        self.open_shift();order=self.checkout();self.handover(order['id'])
        self.request('CASHIER','POST',f"/api/v1/orders/{order['id']}/settle/",{'payments':[{'method':'CASH','amount':'1000'}]},expected=400)
        detail=self.request('CASHIER','GET',f"/api/v1/orders/{order['id']}/")
        self.assertEqual(detail['payment_status'],'UNPAID')
        self.request('MANAGER','POST',f'/api/v1/tables/{self.table.pk}/close_session/',{},expected=409)
        self.assertFalse(CashMovement.objects.exists())

    def test_authorized_empty_kitchen_queue_is_successful(self):
        self.assertEqual(self.request('KITCHEN','GET','/api/v1/kitchen-tickets/'),[])

    def test_cashier_denial_is_explicit_when_tickets_exist(self):
        self.checkout()
        self.request('CASHIER','GET','/api/v1/kitchen-tickets/',expected=403)

    def test_disabled_kitchen_module_denies_owner_access(self):
        BusinessModule.objects.create(business=self.business,key='KITCHEN_DISPLAY',enabled=False)
        self.request('OWNER','GET','/api/v1/kitchen-tickets/',expected=403)
