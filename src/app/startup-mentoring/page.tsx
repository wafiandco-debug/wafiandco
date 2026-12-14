import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig, startupServices } from "@/lib/site";
import Reveal from "@/components/Reveal";
import ServiceIcon from "@/components/ServiceIcon";
import FaqAccordion from "@/components/FaqAccordion";

// Wording note: this page is written to ICAI's Code of Ethics 2026. It states
// the firm's area of work as fact and avoids catchwords, claims of expertise
// or specialisation, comparisons, client names, testimonials and any mention
// of fees (including "free"). Keep it that way when editing.

const url = `${siteConfig.url}/startup-mentoring`;
const title = "Startup Mentoring Services in Kozhikode, Kerala | WAFI & CO.";
const description =
  "Mentoring and advisory for startup founders in Kozhikode, Kerala: DPIIT and Startup India, entity formation, fundraising readiness and ongoing mentoring.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: { title, description, url, type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

const cardGradients = ["bg-gradient-navy", "bg-gradient-saffron", "bg-gradient-gold"];

const faqs = [
  {
    question: "What does startup mentoring cover?",
    answer:
      "Here, startup mentoring means regular guidance for founders on the financial, company-structure, and compliance side of building a business — from DPIIT recognition and entity formation to fundraising readiness and ongoing support as the business grows.",
  },
  {
    question: "What is DPIIT recognition, and why do startups apply for it?",
    answer:
      "DPIIT recognition is granted by the Department for Promotion of Industry and Internal Trade under the Startup India initiative. Recognised startups can apply for benefits such as the income-tax exemption for eligible startups, subject to the conditions in the law. Our article on the Section 140 deduction explains those conditions in detail.",
  },
  {
    question: "Should a startup be a private limited company, an LLP, or a one-person company?",
    answer:
      "It depends on factors such as the number of founders, plans to raise investment, liability, and compliance requirements. A private limited company is commonly chosen by startups that plan to raise equity funding, while LLPs and one-person companies suit other situations. Our article compares the three structures.",
  },
  {
    question: "Do you work with startups outside Kozhikode?",
    answer:
      "Yes. Sessions can be held in person at our Kozhikode office or online, so founders in other parts of Kerala and India can work with us remotely.",
  },
  {
    question: "How do I get started?",
    answer:
      "Use the contact page, phone, or email with a short note about your startup and what you need, and we will arrange a conversation.",
  },
];

const serviceJsonLd = {
  "@context": "https://schema.org",
  "@type": "Service",
  name: "Startup Mentoring Services",
  serviceType: "Startup mentoring and advisory",
  description,
  url,
  provider: {
    "@type": "AccountingService",
    name: siteConfig.fullName,
    url: siteConfig.url,
  },
  areaServed: [
    { "@type": "City", name: "Kozhikode" },
    { "@type": "City", name: "Calicut" },
    { "@type": "State", name: "Kerala" },
    { "@type": "Country", name: "India" },
  ],
  hasOfferCatalog: {
    "@type": "OfferCatalog",
    name: "Startup mentoring services",
    itemListElement: startupServices.map((item) => ({
      "@type": "Offer",
      itemOffered: { "@type": "Service", name: item.title, description: item.body },
    })),
  },
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((faq) => ({
    "@type": "Question",
    name: faq.question,
    acceptedAnswer: { "@type": "Answer", text: faq.answer },
  })),
};

const breadcrumbJsonLd = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: siteConfig.url },
    { "@type": "ListItem", position: 2, name: "Startup Mentoring Services", item: url },
  ],
};

export default function StartupMentoringPage() {
  return (
    <>
      {[serviceJsonLd, faqJsonLd, breadcrumbJsonLd].map((data, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
        />
      ))}

      <section className="relative overflow-hidden bg-banner text-white">
        <div className="absolute inset-0 bg-gradient-to-b from-navy/80 via-navy/70 to-navy/85" />
        <div className="gradient-blob absolute -top-20 -right-20 h-72 w-72 rounded-full bg-saffron/20" />
        <div className="gradient-blob absolute -bottom-24 left-10 h-72 w-72 rounded-full bg-gold/15" />
        <div className="relative mx-auto max-w-6xl px-6 py-20 sm:py-24">
          <p className="animate-in text-sm font-semibold uppercase tracking-[0.2em] text-saffron-light">
            Startup Mentoring Services
          </p>
          <h1 className="animate-in animate-in-delay-1 mt-4 max-w-3xl font-serif text-4xl leading-tight sm:text-5xl">
            Mentoring and advisory for startup founders in{" "}
            <span className="text-gradient-brand">Kozhikode, Kerala.</span>
          </h1>
          <p className="text-body animate-in animate-in-delay-2 mt-6 max-w-2xl text-lg text-white/80">
            <span className="font-bold">{siteConfig.name}</span>, Chartered
            Accountants works with startup founders on DPIIT recognition and
            Startup India, entity formation, fundraising readiness, and ongoing
            mentoring. Sessions are held at our Kozhikode office or online.
          </p>
          <div className="animate-in animate-in-delay-3 mt-10 flex flex-wrap gap-4">
            <Link
              href="/contact"
              className="rounded-full bg-gradient-brand bg-[length:200%_200%] bg-left px-7 py-3 text-sm font-semibold text-navy shadow-md transition-[background-position,transform] duration-300 hover:bg-right hover:-translate-y-0.5"
            >
              Talk to us
            </Link>
            <Link
              href="/insights"
              className="rounded-full border border-white/30 px-7 py-3 text-sm font-semibold text-white transition-all duration-300 hover:bg-white/10 hover:-translate-y-0.5"
            >
              Read the Insights →
            </Link>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-section-saffron py-20">
        <div className="mx-auto max-w-5xl px-6">
          <Reveal>
            <h2 className="font-serif text-3xl text-navy">What startup mentoring covers</h2>
            <p className="text-body mt-4 max-w-3xl text-navy/85">
              The work is organised around four areas, so a founder can start
              with whichever is relevant at the stage the business is at.
            </p>
          </Reveal>
          <div className="mt-10 grid gap-6 sm:grid-cols-2">
            {startupServices.map((item, i) => (
              <Reveal key={item.slug} delay={(i % 2) * 80} className="h-full">
                <div
                  id={item.slug}
                  className="card-glass group h-full scroll-mt-24 rounded-3xl p-8 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-navy/10"
                >
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-xl text-white ${cardGradients[i % cardGradients.length]} transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3`}
                  >
                    <ServiceIcon slug={item.icon} className="h-6 w-6" />
                  </div>
                  <h3 className="mt-5 font-serif text-2xl text-navy">{item.title}</h3>
                  <p className="text-body mt-3 text-navy/85">{item.body}</p>
                  {item.readMore && (
                    <Link
                      href={item.readMore.href}
                      className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-navy transition-colors hover:text-saffron"
                    >
                      {item.readMore.label}
                      <span aria-hidden="true" className="text-saffron">→</span>
                    </Link>
                  )}
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-3xl px-6">
          <Reveal>
            <h2 className="text-center font-serif text-3xl text-navy">
              Frequently asked questions
            </h2>
          </Reveal>
          <Reveal delay={100} className="mt-10">
            <FaqAccordion items={faqs} />
          </Reveal>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-20">
        <div className="relative overflow-hidden rounded-3xl bg-banner px-8 py-14 text-center text-white sm:px-16">
          <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/70 to-black/85" />
          <div className="gradient-blob absolute -top-16 left-1/3 h-56 w-56 rounded-full bg-saffron/30" />
          <h2 className="relative font-serif text-3xl">Discuss your startup</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-white/75">
            Tell us about your startup and what you need, and we will arrange
            a conversation.
          </p>
          <Link
            href="/contact"
            className="relative mt-8 inline-block rounded-full bg-gradient-brand bg-[length:200%_200%] bg-left px-8 py-3 text-sm font-semibold text-navy shadow-md transition-[background-position,transform] duration-300 hover:bg-right hover:-translate-y-0.5"
          >
            Get in touch
          </Link>
        </div>
      </section>
    </>
  );
}
