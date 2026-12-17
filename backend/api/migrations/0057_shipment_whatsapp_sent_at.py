from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('api', '0056_client_warehouse_reminder_status')]
    operations = [
        migrations.AddField(
            model_name='shipment',
            name='whatsapp_sent_at',
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
    ]
