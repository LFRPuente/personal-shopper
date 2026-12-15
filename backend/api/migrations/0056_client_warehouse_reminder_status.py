from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('api', '0055_shipment_internal_comment')]
    operations = [
        migrations.AddField(
            model_name='client',
            name='warehouse_reminder_status',
            field=models.CharField(blank=True, default='', editable=False, max_length=10),
        ),
    ]
