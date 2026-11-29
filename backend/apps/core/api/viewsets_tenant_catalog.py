from rest_framework.response import Response

from apps.orders.models import OrderItem

from .shared import *
from .shared import BaseVS, _branch_accessible

class BusinessVS(BaseVS):
    queryset=Business.objects.all()
    serializer_class=BusinessSerializer
    cafino_write_permission='business.manage'

    def create(self,request,*args,**kwargs):
        if not request.user.is_superuser:
            return Response({'detail':'ایجاد Business جدید فقط برای Platform Admin مجاز است'},status=403)
        return super().create(request,*args,**kwargs)

class BranchVS(BaseVS):
    queryset=Branch.objects.all()
    serializer_class=BranchSerializer
    cafino_write_permission='branches.manage'

    def _validate_activation(self,serializer):
        self._assert_write_permission()
        self._assert_write_scope(serializer.validated_data,serializer.instance)
        instance=serializer.instance
        business=serializer.validated_data.get('business',getattr(instance,'business',None))
        active=serializer.validated_data.get('is_active',getattr(instance,'is_active',True))
        activating=active and (instance is None or not instance.is_active or business.pk!=instance.business_id)
        if not activating:
            return
        # Serialize competing branch activations on the owning business row.
        business=Business.objects.select_for_update().get(pk=business.pk)
        disabled=BusinessModule.objects.filter(business=business,key='MULTI_BRANCH',enabled=False).exists()
        others=Branch.objects.filter(business=business,is_active=True)
        if instance is not None:
            others=others.exclude(pk=instance.pk)
        if disabled and others.exists():
            from rest_framework.exceptions import ValidationError
            raise ValidationError({'is_active':'برای فعال‌کردن شعبه دوم، ابتدا قابلیت چندشعبه‌ای را فعال کنید.'})

    @transaction.atomic
    def perform_create(self,serializer):
        self._validate_activation(serializer)
        super().perform_create(serializer)

    @transaction.atomic
    def perform_update(self,serializer):
        self._validate_activation(serializer)
        super().perform_update(serializer)

class BusinessModuleVS(BaseVS): queryset=BusinessModule.objects.all(); serializer_class=BusinessModuleSerializer; cafino_write_permission='business.manage'; cafino_read_permission='business.manage'

class CategoryVS(BaseVS):
    queryset=Category.objects.all()
    serializer_class=CategorySerializer
    cafino_write_permission=('catalog.manage','inventory.manage')
    cafino_read_permission=('orders.create', 'catalog.manage', 'inventory.view', 'inventory.manage')
    cafino_allow_destroy=True

    def destroy(self,request,*args,**kwargs):
        category=self.get_object()
        if category.products.exists():
            return Response({'detail':'این دسته‌بندی به محصول متصل است؛ ابتدا محصولات را به دستهٔ دیگری منتقل یا حذف کنید.'},status=400)
        if DiscountRule.objects.filter(category=category).exists():
            return Response({'detail':'این دسته‌بندی در قانون تخفیف استفاده شده است؛ ابتدا قانون وابسته را ویرایش یا حذف کنید.'},status=400)
        return super().destroy(request,*args,**kwargs)

class ProductVS(BaseVS):
    cafino_read_permission=('orders.create', 'catalog.manage', 'inventory.view', 'inventory.manage')
    cafino_write_permission=('catalog.manage','inventory.manage')
    cafino_allow_destroy=True
    queryset=Product.objects.select_related("category","preparation_station").all(); serializer_class=ProductSerializer
    filterset_fields=["branch","category","is_available"]; search_fields=["name","sku"]

    def destroy(self,request,*args,**kwargs):
        product=self.get_object()
        if OrderItem.objects.filter(product=product).exists():
            return Response({'detail':'این محصول در سفارش ثبت شده و برای حفظ سابقه قابل حذف نیست. می‌توانید آن را غیرفعال کنید.'},status=400)
        if DiscountRule.objects.filter(product=product).exists():
            return Response({'detail':'این محصول در قانون تخفیف استفاده شده است؛ ابتدا قانون وابسته را ویرایش یا حذف کنید.'},status=400)
        return super().destroy(request,*args,**kwargs)

class CustomerVS(BaseVS): queryset=Customer.objects.all(); serializer_class=CustomerSerializer; search_fields=["name","phone"]; cafino_write_permission='orders.create'; cafino_read_permission=('orders.view', 'orders.create', 'loyalty.manage')
