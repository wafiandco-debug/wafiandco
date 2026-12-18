import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = {
  title: "Page Not Found | " + siteConfig.name,
  description: "The page you're looking for doesn't exist or may have moved.",
  // Next.js always injects its own <meta name="robots" content="noindex">
  // on a 404 response, on top of whatever we set here — so this page
  // always ends up with two robots tags no matter what. Explicitly setting
  // noindex here (rather than leaving it unset, which inherits the root
  // layout's "index, follow") at least keeps both tags in agreement
  // instead of directly contradicting each other.
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <section className="relative overflow-hidden bg-banner text-white">
      <div className="absolute inset-0 bg-gradient-to-b from-navy/80 via-navy/70 to-navy/85" />
      <div className="gradient-blob absolute -top-20 -right-16 h-72 w-72 rounded-full bg-saffron/20" />
      <div className="gradient-blob absolute -bottom-24 -left-10 h-72 w-72 rounded-full bg-gold/15" />
      <div className="relative mx-auto flex min-h-[70vh] max-w-3xl flex-col items-center justify-center px-6 py-24 text-center">
        <p className="eyebrow !text-saffron-light before:!bg-saffron-light">
          404
        </p>
        <h1 className="mt-4 font-serif text-4xl font-extrabold leading-[1.1] sm:text-6xl">
          We couldn&apos;t find{" "}
          <span className="text-gradient-brand">that page.</span>
        </h1>
        <p className="text-body mt-6 max-w-lg text-lg text-white/80">
          The page you&apos;re looking for may have been moved, renamed, or
          no longer exists. Here are a few places to pick up from.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          <Link
            href="/"
            className="btn-primary"
          >
            Go to Homepage
          </Link>
          <Link
            href="/services"
            className="btn-outline-light"
          >
            Browse Services
          </Link>
          <Link
            href="/insights"
            className="btn-outline-light"
          >
            Read Insights
          </Link>
          <Link
            href="/contact"
            className="btn-outline-light"
          >
            Contact Us
          </Link>
        </div>
      </div>
    </section>
  );
}
