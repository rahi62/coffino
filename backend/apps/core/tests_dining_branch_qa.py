from datetime import timedelta
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.businesses.models import Business, Branch, BusinessModule
from apps.core.tenancy import resolve_branch_for_user
from apps.dining.models import Hall, Table
from apps.dining.services import transfer_table_session
from apps.orders.models import Order
from apps.reservations.models import Reservation
from apps.reservations.services import create_reservation, seat_reservation


class BranchActivationQaTests(TestCase):
    def setUp(self):
        self.business=Business.objects.create(name='QA')
        self.primary=Branch.objects.create(business=self.business,name='Primary')
        self.module=BusinessModule.objects.create(business=self.business,key='MULTI_BRANCH',enabled=False)
        self.owner=User.objects.create_user(username='qa-owner',business=self.business,role='OWNER')
        self.client=APIClient();self.client.force_authenticate(self.owner)

    def test_second_active_branch_rejected_when_module_disabled(self):
        response=self.client.post('/api/v1/branches/',{'business':self.business.pk,'name':'Forbidden','is_active':True},format='json')
        self.assertEqual(response.status_code,400)
        self.assertEqual(Branch.objects.filter(business=self.business,is_active=True).count(),1)
        self.assertEqual(resolve_branch_for_user(self.owner).pk,self.primary.pk)

    def test_first_active_branch_allowed_without_multi_branch(self):
        business=Business.objects.create(name='First branch setup')
        BusinessModule.objects.create(business=business,key='MULTI_BRANCH',enabled=False)
        owner=User.objects.create_user(username='qa-new-owner',business=business,role='OWNER')
        self.client.force_authenticate(owner)
        response=self.client.post('/api/v1/branches/',{'business':business.pk,'name':'First'},format='json')
        self.assertEqual(response.status_code,201)

    def test_enabled_multi_branch_allows_second_active_branch(self):
        self.module.enabled=True;self.module.save()
        response=self.client.post('/api/v1/branches/',{'business':self.business.pk,'name':'Second'},format='json')
        self.assertEqual(response.status_code,201)

    def test_inactive_branch_can_be_staged_but_not_activated(self):
        response=self.client.post('/api/v1/branches/',{'business':self.business.pk,'name':'Staged','is_active':False},format='json')
        self.assertEqual(response.status_code,201)
        pk=response.data['id']
        response=self.client.patch(f'/api/v1/branches/{pk}/',{'is_active':True},format='json')
        self.assertEqual(response.status_code,400)
        self.assertFalse(Branch.objects.get(pk=pk).is_active)

    def test_existing_active_branch_remains_editable_with_disabled_module(self):
        response=self.client.patch(f'/api/v1/branches/{self.primary.pk}/',{'name':'Renamed'},format='json')
        self.assertEqual(response.status_code,200)


class ReservationCloseQaTests(TestCase):
    def setUp(self):
        business=Business.objects.create(name='QA')
        self.branch=Branch.objects.create(business=business,name='Main')
        self.owner=User.objects.create_user(username='qa-owner',business=business,branch=self.branch,role='OWNER')
        self.table=Table.objects.create(hall=Hall.objects.create(branch=self.branch,name='QA'),number='QA',capacity=4)
        self.reservation=create_reservation(branch=self.branch,customer_name='QA',phone='',party_size=2,reserved_for=timezone.now(),table=self.table)
        self.reservation=seat_reservation(self.reservation,user=self.owner)
        self.client=APIClient();self.client.force_authenticate(self.owner)

    def close(self,table=None):
        return self.client.post(f'/api/v1/tables/{(table or self.table).pk}/close_session/',{},format='json')

    def test_close_completes_only_the_seated_reservation(self):
        future=create_reservation(branch=self.branch,customer_name='Future QA',phone='',party_size=2,reserved_for=timezone.now()+timedelta(days=1),table=self.table)
        response=self.close()
        self.assertEqual(response.status_code,200)
        self.reservation.refresh_from_db();future.refresh_from_db();self.table.refresh_from_db()
        self.assertEqual(self.reservation.status,Reservation.Status.COMPLETED)
        self.assertEqual(future.status,Reservation.Status.PENDING)
        self.assertEqual(self.table.status,Table.Status.RESERVED)

    def test_open_order_blocks_close_and_preserves_reservation(self):
        Order.objects.create(branch=self.branch,order_number=1,order_type='DINE_IN',table_session=self.reservation.seated_session,status=Order.Status.CONFIRMED)
        self.assertEqual(self.close().status_code,409)
        self.reservation.refresh_from_db();self.reservation.seated_session.refresh_from_db()
        self.assertEqual(self.reservation.status,Reservation.Status.SEATED)
        self.assertTrue(self.reservation.seated_session.is_open)

    def test_transferred_session_completes_original_reservation(self):
        destination=Table.objects.create(hall=self.table.hall,number='QA-new',capacity=4)
        transfer_table_session(self.reservation.seated_session,destination,user=self.owner)
        self.assertEqual(self.close(destination).status_code,200)
        self.reservation.refresh_from_db()
        self.assertEqual(self.reservation.status,Reservation.Status.COMPLETED)

    def test_table_list_contains_branch_for_qr_menu_matching(self):
        response=self.client.get('/api/v1/tables/')
        self.assertEqual(response.status_code,200)
        self.assertIn('branch',response.data[0])
        self.assertEqual(response.data[0]['branch'],self.branch.pk)
