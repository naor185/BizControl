import { apiFetch } from "@/lib/api";
export type CustomerPayment = {
    kind:"request"|"deposit"; id:string; studio_name:string; studio_slug:string; label:string;
    amount_cents:number; status:"waiting"|"reported"|"paid"|"canceled"; appointment_at?:string|null; created_at?:string|null;
};
export type CustomerPaidSummary={client_id:string;studio_id:string;net_cents:number};
export type HealthStatus={id:string;studio_name:string;studio_slug:string;title:string;status:string;created_at:string|null;can_fill:boolean};
export const formatMoney=(cents:number)=>new Intl.NumberFormat("he-IL",{style:"currency",currency:"ILS",maximumFractionDigits:2}).format(cents/100);
export function getPayments(){return apiFetch<CustomerPayment[]>("/api/marketplace/auth/my-payments")}
export async function openPayment(p:CustomerPayment){
    const result=await apiFetch<{url:string}>(`/api/marketplace/auth/my-payments/${p.kind}/${encodeURIComponent(p.id)}/checkout`);
    window.location.assign(result.url);
}
