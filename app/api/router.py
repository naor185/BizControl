from fastapi import APIRouter, Depends

from app.core.permissions import no_workers, workers_read_only, require_permission, writes_need   # the workers' reach on the server (2026-10-13)
from app.core.permissions import workers_with   # …and what the owner switched on for a worker (2026-10-27)
from app.api.client_routes import router as client_router
from app.api.auth_routes import router as auth_router
from app.api.studio_routes import router as studio_router
from app.api.appointment_routes import router as appointment_router
from app.api.artist_routes import router as artist_router
from app.api.payment_routes import router as payment_router
from app.api.calendar_routes import router as calendar_router
from app.api.automation_routes import router as automation_router
from app.api.message_routes import router as message_router
from app.api.upload_routes import router as upload_router
from app.api.public_routes import router as public_router
from app.api.google_routes import google_router
from app.api.dashboard_routes import router as dashboard_router
from app.api.expense_routes import router as expense_router
from app.api.staff_routes import router as staff_router
from app.api.goal_routes import router as goal_router
from app.api.product_routes import router as product_router
from app.api.export_routes import router as export_router
from app.api.webhook_routes import router as webhook_router
from app.api.superadmin_routes import router as superadmin_router
from app.api.lead_routes import router as lead_router
from app.api.billing_routes import router as billing_router
from app.api.booking_request_routes import router as booking_request_router
from app.api.notification_routes import router as notification_router
from app.api.task_routes import router as task_router
from app.api.tutorial_routes import router as tutorial_router
from app.api.viki_routes import router as viki_router
from app.api.coupon_routes import router as coupon_router, public_router as coupon_public_router
from app.api.account_routes import router as account_router
from app.api.review_report_routes import router as review_report_router
from app.api.crm_routes import router as crm_router
from app.api.whatsapp_center_routes import router as whatsapp_center_router
from app.api.customer_club_routes import router as customer_club_router, design_router as wallet_design_router
from app.api.nfc_routes import router as nfc_router
from app.api.schedule_routes import router as schedule_router
from app.api.request_routes import router as request_router
from app.api.pos_routes import router as pos_router
from app.api.security_routes import router as security_router
from app.api.superadmin_features_routes import router as superadmin_features_router
from app.api.service_routes import router as service_router
from app.api.push_routes import router as push_router
from app.api.wait_list_routes import router as wait_list_router
from app.api.booking_routes import router as booking_router
from app.api.marketplace_routes import router as marketplace_router
from app.api.location_routes import router as location_router
from app.api.activity_routes import router as activity_router
from app.api.data_export_routes import router as data_export_router
from app.api.module_me_routes import router as module_me_router
from app.api.invite_routes import router as invite_router
from app.api.broadcast_routes import router as broadcast_router
from app.api.obligation_routes import router as obligation_router
from app.api.marketplace_customer_routes import router as marketplace_customer_router
from app.api.business_routes import router as business_router
from app.api.invoice_routes import router as invoice_router
from app.api.gift_card_routes import router as gift_card_router, public_router as gift_card_public_router
from app.api.whatsapp_mgmt_routes import router as whatsapp_mgmt_router
from app.api.email_center_routes import router as email_center_router
from app.api.studio_features_me_routes import router as studio_features_me_router
from app.api.call_routes import router as call_router
from app.api.call_webhook_routes import router as call_webhook_router
from app.api.migration_routes import router as migration_router
from app.api.admin_migration_routes import router as admin_migration_router
from app.api.class_settings_routes import router as class_settings_router
from app.api.class_routes import router as class_router
from app.api.membership_routes import router as membership_router, rules_router as penalty_rules_router
from app.api.customer_class_routes import router as customer_class_router
from app.api.course_routes import router as course_router
from app.api.room_rental_routes import router as room_rental_router
from app.api.health_form_routes import router as health_form_router, public_router as health_public_router
from app.api.payment_request_routes import router as payment_request_router, public_router as payment_request_public_router
from app.api.card_pay_routes import router as card_pay_router
from app.api.worker_goal_routes import router as worker_goal_router
from app.api.lucky_draw_routes import router as lucky_draw_router
from app.api.admin_message_routes import router as admin_message_router

api_router = APIRouter()
api_router.include_router(studio_router)
api_router.include_router(auth_router)
api_router.include_router(client_router)
api_router.include_router(appointment_router)
api_router.include_router(artist_router)
api_router.include_router(payment_router)
api_router.include_router(calendar_router)
api_router.include_router(automation_router, dependencies=[Depends(writes_need("settings"))])
api_router.include_router(message_router, dependencies=[Depends(no_workers())])
api_router.include_router(upload_router, dependencies=[Depends(writes_need("settings"))])
api_router.include_router(public_router)
api_router.include_router(google_router)
api_router.include_router(dashboard_router, dependencies=[Depends(no_workers())])
api_router.include_router(expense_router, dependencies=[Depends(require_permission("money"))])
api_router.include_router(staff_router)
api_router.include_router(goal_router, dependencies=[Depends(require_permission("money"))])
api_router.include_router(product_router, dependencies=[Depends(workers_with("pos", read_only=True))])   # the till reads them
api_router.include_router(export_router, dependencies=[Depends(require_permission("money"))])
api_router.include_router(webhook_router)
api_router.include_router(superadmin_router)
api_router.include_router(lead_router, dependencies=[Depends(workers_with("clients"))])
api_router.include_router(billing_router)
api_router.include_router(booking_request_router, dependencies=[Depends(workers_with("clients", read_free=True))])
api_router.include_router(notification_router)
api_router.include_router(task_router)
api_router.include_router(tutorial_router)          # the guided tours' state (2026-10-15)
api_router.include_router(viki_router)              # ויקי, the business's assistant (2026-10-16)
api_router.include_router(coupon_router)
api_router.include_router(coupon_public_router)
api_router.include_router(account_router)
api_router.include_router(review_report_router)
api_router.include_router(crm_router)
api_router.include_router(whatsapp_center_router)
api_router.include_router(customer_club_router, dependencies=[Depends(no_workers())])
api_router.include_router(lucky_draw_router, dependencies=[Depends(no_workers())])   # Lucky Club raffles (2026-11-04)
api_router.include_router(wallet_design_router, dependencies=[Depends(no_workers())])
api_router.include_router(nfc_router)
api_router.include_router(schedule_router)
api_router.include_router(request_router)
api_router.include_router(pos_router, dependencies=[Depends(workers_with("pos"))])
api_router.include_router(security_router)
api_router.include_router(superadmin_features_router)
api_router.include_router(service_router, dependencies=[Depends(workers_read_only())])
api_router.include_router(push_router)
api_router.include_router(wait_list_router, dependencies=[Depends(workers_read_only())])
api_router.include_router(booking_router)
api_router.include_router(marketplace_router)
api_router.include_router(location_router)
api_router.include_router(activity_router)
api_router.include_router(data_export_router)
api_router.include_router(module_me_router)
api_router.include_router(invite_router)
api_router.include_router(broadcast_router, dependencies=[Depends(workers_read_only())])
api_router.include_router(obligation_router, dependencies=[Depends(require_permission("money"))])
api_router.include_router(marketplace_customer_router)
api_router.include_router(business_router)
api_router.include_router(invoice_router, dependencies=[Depends(require_permission("receipts"))])
api_router.include_router(gift_card_router, dependencies=[Depends(workers_with("pos", only_paths=("/gift-cards/redeem",)))])   # the till redeems
api_router.include_router(gift_card_public_router)
api_router.include_router(whatsapp_mgmt_router, dependencies=[Depends(require_permission("settings"))])
api_router.include_router(email_center_router, dependencies=[Depends(require_permission("settings"))])
api_router.include_router(studio_features_me_router)
api_router.include_router(call_router, dependencies=[Depends(no_workers())])
api_router.include_router(call_webhook_router)
api_router.include_router(migration_router)
api_router.include_router(class_settings_router)
api_router.include_router(class_router)
api_router.include_router(membership_router)
api_router.include_router(course_router)
api_router.include_router(room_rental_router)
api_router.include_router(penalty_rules_router)
api_router.include_router(customer_class_router)
api_router.include_router(admin_migration_router)
api_router.include_router(health_form_router)
api_router.include_router(health_public_router)
api_router.include_router(payment_request_router)
api_router.include_router(worker_goal_router)       # each worker's sales goal and their month (2026-10-27)
api_router.include_router(payment_request_public_router)
api_router.include_router(card_pay_router)
api_router.include_router(admin_message_router)
