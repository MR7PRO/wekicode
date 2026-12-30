import { Button } from "@/components/ui/button";
import { ArrowLeft, Users, HelpCircle, Briefcase, FileText, Code2, Terminal, Wifi, Coins, BookOpen } from "lucide-react";
import { Link } from "react-router-dom";

export function HeroSection() {
  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden bg-gradient-hero pt-28 lg:pt-32">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 home-tech-grid" />
        <div className="absolute inset-x-0 top-0 h-1/2 home-signal-field" />
        <div className="absolute right-[8%] top-[18%] h-48 w-48 rounded-full border border-primary/20 home-pulse-node" />
        <div className="absolute left-[10%] bottom-[18%] h-36 w-36 rounded-full border border-accent/20 home-pulse-node" />
        <div className="absolute left-[46%] top-[54%] h-28 w-28 rounded-full border border-success/20 home-pulse-node" />
      </div>

      <div className="container mx-auto px-4 relative z-10">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,0.72fr)] gap-10 lg:gap-12 items-center max-w-7xl mx-auto">
          <div className="text-center lg:text-right">
          <div data-home-hero="badge" className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-success/20 border border-success/30 mb-8 opacity-0">
            <span className="text-lg">🇵🇸</span>
            <span className="text-sm font-medium text-success">صنع في فلسطين - من غزة للعالم</span>
          </div>

          <h1 data-home-hero="title" className="text-4xl md:text-6xl lg:text-7xl font-black leading-tight mb-6 opacity-0">
            <span className="text-foreground">منصة </span>
            <span className="inline-block font-black transition-all duration-300 cursor-default group home-logo-code">
              <span className="text-gradient-primary">
                Weki
              </span>
              <span className="text-gradient-accent">
                Code
              </span>
            </span>
            <br />
            <span className="text-foreground">لمستقبل المبرمجين</span>
          </h1>

          <p data-home-hero="copy" className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto lg:mx-0 mb-8 opacity-0">
            نموذج أولي أكاديمي فلسطيني يربط التعلم التقني وتبادل المعرفة والملفات المهنية وفرص العمل الحر. الوصول إلى مساحات العمل والمكافآت الفعلية رؤية مستقبلية تعتمد على الشراكات.
          </p>

          <div data-home-hero="actions" className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4 mb-12">
            <Link to="/jobs">
              <Button variant="hero" size="xl">
                ابدأ الآن
                <ArrowLeft className="w-5 h-5" />
              </Button>
            </Link>
            <Link to="/courses">
              <Button variant="glass" size="xl">
                استكشف الدورات
              </Button>
            </Link>
          </div>

          <div className="rounded-xl border border-primary/30 bg-card/50 p-4 text-sm text-muted-foreground">
            نسخة عرض أكاديمية: قد تحتوي على بيانات تجريبية، ولا تمثل إحصاءات مستخدمين أو مدفوعات أو شراكات فعلية.
          </div>
          </div>

          <div className="home-command-center relative hidden lg:block opacity-0" aria-hidden="true">
            <div className="relative min-h-[520px] overflow-hidden rounded-[2rem] border border-border/60 bg-card/60 backdrop-blur-2xl shadow-card">
              <div className="home-scan-line absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-primary/0 via-primary/20 to-primary/0" />
              <div className="absolute inset-0 home-panel-grid" />
              <div className="relative z-10 p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-border/50 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 border border-primary/20">
                      <Terminal className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-foreground">مركز تشغيل المنصة</div>
                      <div className="text-xs text-muted-foreground">تعلم • عمل • مجتمع • مكافآت</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-success home-pulse-node" />
                    <span className="text-xs text-success font-semibold">نموذج توضيحي</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[
                    { icon: Code2, label: "أسئلة", value: "نقاشات", tone: "primary" },
                    { icon: BookOpen, label: "تعلم", value: "دورات", tone: "accent" },
                    { icon: Briefcase, label: "فرص", value: "مشاريع", tone: "success" },
                    { icon: Coins, label: "نقاط", value: "مكافآت", tone: "warning" },
                  ].map((item) => {
                    const Icon = item.icon;
                    const toneClass = item.tone === "primary" ? "text-primary bg-primary/10 border-primary/20" : item.tone === "accent" ? "text-accent bg-accent/10 border-accent/20" : item.tone === "success" ? "text-success bg-success/10 border-success/20" : "text-warning bg-warning/10 border-warning/20";
                    return (
                      <div key={item.label} className="home-flow-chip rounded-2xl border border-border/60 bg-background/70 p-4 shadow-card">
                        <div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl border ${toneClass}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="text-xs text-muted-foreground">{item.label}</div>
                        <div className="text-lg font-black text-foreground">{item.value}</div>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-2xl border border-border/60 bg-background/70 p-4">
                  <div className="mb-4 flex items-center justify-between">
                    <span className="text-sm font-bold text-foreground">مثال لمسار مطوّر</span>
                    <Wifi className="w-4 h-4 text-primary home-pulse-node" />
                  </div>
                  <div className="space-y-3">
                    {["اختبار React", "إجابة سؤال", "استعراض الملف", "استعراض المكافآت"].map((step, index) => (
                      <div key={step} className="flex items-center gap-3">
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{index + 1}</div>
                        <div className="h-2 flex-1 rounded-full bg-secondary overflow-hidden">
                          <div className="h-full rounded-full bg-gradient-primary" style={{ width: `${92 - index * 16}%` }} />
                        </div>
                        <span className="w-24 text-xs text-muted-foreground">{step}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  {["Gaza", "Remote", "Workspace"].map((label) => (
                    <div key={label} className="rounded-xl border border-border/60 bg-background/60 p-3">
                      <div className="mx-auto mb-2 h-2 w-2 rounded-full bg-success home-pulse-node" />
                      <div className="text-xs font-semibold text-foreground">{label}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 animate-bounce">
        <div className="w-6 h-10 rounded-full border-2 border-primary/50 flex items-start justify-center p-2">
          <div className="w-1.5 h-3 bg-primary rounded-full animate-pulse" />
        </div>
      </div>
    </section>
  );
}
