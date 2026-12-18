import type { Metadata } from "next";
import Link from "next/link";
import { industries, services, siteConfig, startupServices } from "@/lib/site";
import Reveal from "@/components/Reveal";
import ServiceIcon from "@/components/ServiceIcon";
import IndustryIcon from "@/components/IndustryIcon";

export const metadata: Metadata = {
  alternates: { canonical: siteConfig.url },
};

// Plain descriptions of how the firm works. ICAI's Code of Ethics 2026 (FAQ 43)
// bars catchwords and quality claims on a firm's website, so no "expertise",
// "excellence", "integrity" or "stay ahead of everything" style wording here.
const whyUs = [
  {
    title: "Compliance work",
    body: "Audit, GST, income tax, and MCA work follows the applicable laws and ICAI standards.",
  },
  {
    title: "Direct contact",
    body: "You deal directly with the people handling your accounts.",
  },
  {
    title: "Advisory support",
    body: "Advisory support covers cash flow planning, growth planning, and financial decisions.",
  },
];

const cardGradients = [
  "bg-gradient-navy",
  "bg-gradient-saffron",
  "bg-gradient-gold",
];

// Icon-chip tints cycled across the industry tiles (navy / saffron / gold).
const industryTones = [
  "bg-navy/5 text-navy",
  "bg-saffron/10 text-saffron",
  "bg-gold/15 text-gold",
];

// One icon per "Why WAFI & CO." card, in the same order as `whyUs`.
const whyIcons = [
  // shield with a check — compliance
  <>
    <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" />
    <path d="M9 12l2 2 4-4" />
  </>,
  // speech bubble — responsive, personal service
  <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z" />,
  // rising line — business-first advice
  <>
    <path d="M3 17l6-6 4 4 8-8" />
    <path d="M15 7h6v6" />
  </>,
];

export default function Home() {
  return (
    <>
      <section className="relative overflow-hidden bg-banner text-white">
        <div className="absolute inset-0 bg-gradient-to-br from-navy/90 via-navy/75 to-navy/90" />
        <div className="gradient-blob absolute -top-24 -right-24 h-96 w-96 rounded-full bg-saffron/25" />
        <div className="gradient-blob absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-gold/20" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 sm:py-28 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="animate-in eyebrow !text-saffron-light before:!bg-saffron-light">
              Chartered Accountants · Calicut
            </p>
            <h1 className="animate-in animate-in-delay-1 mt-5 max-w-2xl font-serif text-4xl font-extrabold leading-[1.08] sm:text-6xl">
              Startup mentoring and advisory in{" "}
              <span className="text-gradient-brand">Kerala.</span>
            </h1>
            <p className="text-body animate-in animate-in-delay-2 mt-6 max-w-xl text-base text-white/80 sm:text-lg">
              <span className="font-bold text-white">{siteConfig.name}</span>, Chartered
              Accountants works with startup founders on DPIIT recognition,
              entity formation, fundraising readiness, and ongoing mentoring. The
              firm also provides audit, tax, GST, accounting, and related
              services.
            </p>
            <div className="animate-in animate-in-delay-3 mt-9 flex flex-wrap gap-4">
              <Link href="/contact" className="btn-primary">
                Talk to us
              </Link>
              <Link href="/startup-mentoring" className="btn-outline-light">
                Startup services →
              </Link>
            </div>
          </div>

          <div className="animate-in animate-in-delay-3 panel-dark p-6 sm:p-7">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-saffron-light">
              Startup mentoring
            </p>
            <ul className="mt-4 divide-y divide-white/10">
              {startupServices.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={`/startup-mentoring#${item.slug}`}
                    className="group flex items-center gap-4 py-3.5 transition-colors hover:text-saffron-light"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-saffron-light">
                      <ServiceIcon slug={item.icon} className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-semibold leading-snug">
                      {item.title}
                    </span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="shrink-0 text-white/50 transition-transform duration-300 group-hover:translate-x-1 group-hover:text-saffron-light" aria-hidden="true">
                      <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <Reveal className="flex items-end justify-between gap-6">
            <div>
              <p className="eyebrow">Startups</p>
              <h2 className="mt-3 font-serif text-3xl sm:text-4xl">
                Startup Mentoring Services<span className="text-saffron">.</span>
              </h2>
              <p className="text-body mt-4 max-w-3xl text-navy/80">
                Mentoring and advisory for startup founders, from recognition
                and entity formation to fundraising readiness and ongoing
                support.
              </p>
            </div>
            <Link
              href="/startup-mentoring"
              className="hidden shrink-0 text-sm font-semibold text-saffron hover:underline sm:block"
            >
              About startup mentoring →
            </Link>
          </Reveal>
          <div className="mt-12 grid gap-5 lg:grid-cols-3">
            {startupServices.map((item, i) => {
              const dark = i === 0;
              const wide = i === 0 || i === 3;
              return (
                <Reveal key={item.slug} delay={i * 80} className={`h-full ${wide ? "lg:col-span-2" : ""}`}>
                  <div
                    className={`card-lift flex h-full flex-col rounded-3xl border p-7 sm:p-8 ${
                      dark
                        ? "border-transparent bg-gradient-hero text-white shadow-xl shadow-navy/20"
                        : "border-navy/10 bg-white shadow-sm"
                    }`}
                  >
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                        dark ? "bg-white/10 text-saffron-light" : `text-white ${cardGradients[i % cardGradients.length]}`
                      }`}
                    >
                      <ServiceIcon slug={item.icon} className="h-6 w-6" />
                    </div>
                    <h3 className="mt-5 font-serif text-xl font-bold sm:text-2xl">{item.title}</h3>
                    {/* Left-aligned (no text-body): justified text leaves uneven gaps in narrow cards. */}
                    <p className={`mt-3 text-sm leading-relaxed sm:text-base ${dark ? "text-white/80" : "text-navy/80"}`}>
                      {item.body}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </div>
          <Link
            href="/startup-mentoring"
            className="mt-8 inline-block text-sm font-semibold text-saffron hover:underline sm:hidden"
          >
            About startup mentoring →
          </Link>
        </div>
      </section>

      <section className="relative overflow-hidden bg-section-saffron py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <Reveal className="flex items-end justify-between gap-6">
            <div>
              <p className="eyebrow">Services</p>
              <h2 className="mt-3 font-serif text-3xl sm:text-4xl">Our Services</h2>
            </div>
            <Link href="/services" className="hidden sm:block text-sm font-semibold text-saffron hover:underline">
              View all services →
            </Link>
          </Reveal>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {services.filter((service) => !service.href).map((service, i) => (
              <Reveal key={service.slug} delay={(i % 3) * 80} className="h-full">
                <Link
                  href={`/services#${service.slug}`}
                  id={service.slug}
                  className="card-glass card-lift group block h-full scroll-mt-24 p-7"
                >
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl text-white ${cardGradients[i % cardGradients.length]} transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3`}
                  >
                    <ServiceIcon slug={service.slug} className="h-6 w-6" />
                  </div>
                  <h3 className="mt-5 font-serif text-xl font-bold">{service.title}</h3>
                  <p className="text-body mt-2 text-sm text-navy/80">
                    {service.summary}
                  </p>
                  {/* Always visible (not hover-only) so touch screens see it too. */}
                  <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-navy">
                    Learn more
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" className="text-saffron transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true">
                      <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </Link>
              </Reveal>
            ))}
          </div>
          <Link href="/services" className="mt-8 inline-block sm:hidden text-sm font-semibold text-saffron hover:underline">
            View all services →
          </Link>
        </div>
      </section>

      <section className="py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <Reveal>
            <p className="eyebrow">Industries</p>
            <h2 className="mt-3 font-serif text-3xl sm:text-4xl">
              Industries we serve<span className="text-saffron">.</span>
            </h2>
            <p className="text-body mt-4 max-w-3xl text-navy/75">
              We work with clients across a range of industries, including
              those listed below.
            </p>
          </Reveal>
          <div className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
            {industries.map((industry, i) => (
              <Reveal key={industry.slug} delay={(i % 6) * 60} className="h-full">
                <div className="card-lift flex h-full flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4 shadow-sm">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${industryTones[i % industryTones.length]}`}
                  >
                    <IndustryIcon slug={industry.slug} className="h-5 w-5" />
                  </div>
                  <span className="text-sm font-medium leading-snug text-navy">
                    {industry.label}
                  </span>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-gradient-hero py-20 text-white sm:py-24">
        <div className="gradient-blob absolute -top-24 right-0 h-80 w-80 rounded-full bg-saffron/20" />
        <div className="relative mx-auto max-w-6xl px-6">
          <Reveal>
            <p className="eyebrow !text-saffron-light before:!bg-saffron-light">Approach</p>
            <h2 className="mt-3 font-serif text-3xl sm:text-4xl">How we work</h2>
          </Reveal>
          <div className="mt-12 grid gap-5 sm:grid-cols-3">
            {whyUs.map((item, i) => (
              <Reveal key={item.title} delay={i * 100} className="h-full">
                <div className="panel-dark h-full p-7 transition-transform duration-300 hover:-translate-y-1">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-saffron-light">
                    <svg
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      {whyIcons[i]}
                    </svg>
                  </div>
                  <h3 className="mt-5 font-serif text-xl font-bold">{item.title}</h3>
                  <p className="text-body mt-2 text-sm text-white/75">
                    {item.body}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
        <div className="relative overflow-hidden rounded-[2rem] bg-banner px-8 py-16 text-center text-white sm:px-16">
          <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/70 to-black/85" />
          <div className="gradient-blob absolute -top-16 left-1/4 h-56 w-56 rounded-full bg-saffron/30" />
          <div className="gradient-blob absolute -bottom-20 right-1/4 h-64 w-64 rounded-full bg-gold/25" />
          <h2 className="relative font-serif text-3xl sm:text-4xl">
            Get in touch
          </h2>
          <p className="relative mx-auto mt-4 max-w-xl text-white/75">
            We provide audit, taxation, compliance, advisory, and corporate
            services. Contact us to discuss your requirements.
          </p>
          <Link href="/contact" className="btn-primary relative mt-8">
            Connect
          </Link>
        </div>
      </section>
    </>
  );
}
