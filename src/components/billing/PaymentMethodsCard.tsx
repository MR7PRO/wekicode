import { Wallet } from "lucide-react";
import jawwalPayAsset from "@/assets/payments/jawwal-pay.png.asset.json";
import bankOfPalestineAsset from "@/assets/payments/bank-of-palestine.png.asset.json";
import palPayAsset from "@/assets/payments/pal-pay.png.asset.json";

const jawwalPayLogo = jawwalPayAsset.url;
const bankOfPalestineLogo = bankOfPalestineAsset.url;
const palPayLogo = palPayAsset.url;

export const WHATSAPP_NUMBER = "972598754887";
export const ACCOUNT_NUMBER = "0598754887";
export const ACCOUNT_HOLDER = "أيهم الهور";

const paymentMethods = [
  { id: "jawwal-pay", name: "محفظة جوّال باي", logo: jawwalPayLogo, ring: "from-emerald-500/20 to-emerald-500/5" },
  { id: "bank-of-palestine", name: "بنك فلسطين", logo: bankOfPalestineLogo, ring: "from-blue-700/20 to-amber-400/5" },
  { id: "pal-pay", name: "محفظة PalPay", logo: palPayLogo, ring: "from-blue-600/20 to-orange-500/5" },
];

export function PaymentMethodsCard(_props: { userId?: string }) {
  return (
    <div className="glass rounded-2xl p-6 border-border/50 space-y-5">
      <div>
        <h3 className="text-lg font-bold text-foreground flex items-center gap-2 mb-1">
          <Wallet className="w-5 h-5 text-primary" />
          طرق الدفع المقترحة (غير مفعّلة)
        </h3>
        <p className="text-sm text-muted-foreground">
          أمثلة لطرق دفع يمكن دراستها مستقبلاً؛ لا يوجد تكامل أو شراكة أو تحصيل مالي في النسخة الأكاديمية.
        </p>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        {paymentMethods.map((m) => (
          <div
            key={m.id}
            className={`rounded-xl border border-border/60 bg-gradient-to-br ${m.ring} p-4 flex flex-col items-center text-center`}
          >
            <div className="h-16 w-full flex items-center justify-center bg-white rounded-lg mb-3 p-2">
              <img
                src={m.logo}
                alt={m.name}
                width={120}
                height={60}
                loading="lazy"
                className="max-h-12 w-auto object-contain"
              />
            </div>
            <div className="font-bold text-sm text-foreground">{m.name}</div>
            <div className="text-[11px] text-muted-foreground mt-1">مثال توضيحي</div>
          </div>
        ))}
      </div>

      <p className="text-sm text-muted-foreground">الاشتراك والفاتورة سجلات تجريبية، ولا تطلب المنصة تحويل أي مبلغ.</p>
    </div>
  );
}
