export const siteConfig = {
  name: "WAFI & CO.",
  fullName: "WAFI & CO., Chartered Accountants",
  url: "https://www.wafiandco.com",
  description:
    "Startup Mentoring, Audit, Virtual CFO, GST, ITR, Incorporation, Certifications, Advisory, Corporate Restructuring, BPR and Accounting Services in Calicut, Kerala.",
  phone: "+91 90488 69699",
  phoneHref: "tel:+919048869699",
  // Backend recipient for form submissions (Contact + Career) — do not
  // change without also updating GMAIL_USER, since mail is sent via this
  // Gmail account's SMTP credentials.
  email: "wafiandco@gmail.com",
  // Publicly displayed contact email (Footer, Contact page).
  publicEmail: "info@wafiandco.com",
  address: "II Floor, R Square, Kannur Rd, Puthiyangadi, Kozhikode, Kerala 673021",
  social: {
    instagram: "https://www.instagram.com/wafiandco_ca/",
    googleProfile: "https://share.google/VzTK3Ffd51uRMbedq",
    facebook: "https://www.facebook.com/share/18g6Vp18WW/",
    whatsapp: "https://wa.me/919048869699",
    linkedin: "https://www.linkedin.com/company/wafi-co-chartered-accountants/",
  },
  googleAnalyticsId: "G-DXWSYYBJLZ",
};

export const founder = {
  name: "CA Wafi Muhsin A.",
  credentials: "B.Com, ACA",
  linkedin: "https://in.linkedin.com/in/ca-wafi-muhsin-a-864040202",
  instagram: "https://www.instagram.com/wafi_muhsin/",
  facebook: "https://www.facebook.com/wafi.muhsin/",
  youtube: "https://youtube.com/@cawafimuhsin?si=xkI8HTjDIBul5hXr",
};

export const navLinks = [
  { label: "Home", href: "/" },
  { label: "Startups", href: "/startup-mentoring" },
  { label: "About", href: "/about" },
  { label: "Services", href: "/services" },
  { label: "Insights", href: "/insights" },
  { label: "Career", href: "/career" },
];

// The four startup offerings, shown on the home page and the Startup
// Mentoring page. Plain descriptions of the work only — ICAI's Code of Ethics
// 2026 bars catchwords, claims of expertise, and any mention of fees.
export const startupServices = [
  {
    slug: "dpiit-startup-india",
    icon: "certifications",
    title: "DPIIT recognition & Startup India",
    body: "Assistance with applying for DPIIT recognition through the Startup India portal, and with the income-tax exemption available to eligible startups (Section 140 of the Income-tax Act, 2025, earlier Section 80-IAC), subject to the applicable conditions.",
    readMore: {
      label: "Read the Section 140 guide",
      href: "/insights/section-140-startup-deduction-80iac-eligibility-guide",
    },
  },
  {
    slug: "entity-formation",
    icon: "incorporation",
    title: "Entity Formation",
    body: "Choosing between a private limited company, an LLP, and a one-person company; incorporation; and setting up registrations and compliance from the start.",
    readMore: {
      label: "Compare the three structures",
      href: "/insights/private-limited-vs-llp-vs-opc-for-startups",
    },
  },
  {
    slug: "fundraising-readiness",
    icon: "virtual-cfo",
    title: "Fundraising readiness",
    body: "Financial planning and models, cap table management, and preparing documentation and records for investor due diligence.",
  },
  {
    slug: "ongoing-mentoring",
    icon: "advisory",
    title: "Ongoing mentoring",
    body: "Regular mentoring sessions and Virtual CFO support covering budgeting, cash flow, and MIS reporting as the business grows.",
    readMore: { label: "See Virtual CFO services", href: "/services#virtual-cfo" },
  },
];

export const services = [
  {
    slug: "startup-mentoring",
    title: "Startup Mentoring Services",
    summary:
      "Mentoring and advisory for startup founders — DPIIT recognition and Startup India, entity formation, fundraising readiness, and ongoing mentoring.",
    // Has its own page; every other service lives on /services.
    href: "/startup-mentoring",
  },
  {
    slug: "audit",
    title: "Audit",
    summary:
      "Statutory, internal, and tax audits carried out in line with ICAI standards.",
  },
  {
    slug: "virtual-cfo",
    title: "Virtual CFO",
    summary:
      "Outsourced financial leadership — budgeting, cash flow management, and MIS reporting to help you make sharper business decisions.",
  },
  {
    slug: "gst",
    title: "GST",
    summary:
      "End-to-end GST registration, return filing, reconciliation, and advisory to keep your business on the right side of compliance.",
  },
  {
    slug: "itr",
    title: "ITR Filing",
    summary:
      "Accurate, on-time income tax return filing for individuals and businesses, with proactive tax planning guidance.",
  },
  {
    slug: "accounting",
    title: "Accounting Services",
    summary:
      "Day-to-day bookkeeping and accounting support so your books stay clean, current, and audit-ready year round.",
  },
  {
    slug: "mca-filings",
    title: "MCA Filings",
    summary:
      "Timely ROC and MCA compliance filings — annual returns, financial statements, and event-based forms — to keep your company in good standing.",
  },
  {
    slug: "incorporation",
    title: "Incorporation Services",
    summary:
      "End-to-end company and LLP incorporation — name approval, documentation, and registration — so you start on a solid legal footing.",
  },
  {
    slug: "certifications",
    title: "Certifications",
    summary:
      "CA certification services — net worth, turnover, and other statutory certificates prepared accurately for banks, tenders, and regulatory needs.",
  },
  {
    slug: "advisory",
    title: "Advisory Services",
    summary:
      "CA advisory services covering business structuring, financial planning, and strategic decisions — practical guidance grounded in your numbers.",
  },
  {
    slug: "corporate-restructuring",
    title: "Corporate Restructuring",
    summary:
      "Structuring and restructuring support for mergers, demergers, and ownership changes — helping your business reorganise for growth, efficiency, or succession.",
  },
  {
    slug: "bpr",
    title: "Business Process Reengineering (BPR)",
    summary:
      "Reviewing and redesigning core financial and operational processes to remove inefficiencies and build a stronger, more scalable business.",
  },
  {
    slug: "trademark",
    title: "Trademark Registration",
    summary:
      "Trademark search, filing, and registration support to help you protect your brand name, logo, and identity.",
  },
];

export const industries = [
  { slug: "manufacturing", label: "Manufacturing & Distribution" },
  { slug: "real-estate", label: "Real Estate & Construction" },
  { slug: "healthcare", label: "Health Care" },
  { slug: "hospitality", label: "Hospitality" },
  { slug: "food-beverages", label: "Food & Beverages" },
  { slug: "it-ecommerce", label: "IT & E-commerce" },
  { slug: "trading", label: "Trading, Export & Import" },
  { slug: "automotive", label: "Automotive Industry" },
  { slug: "sports-brands", label: "Sports Brands" },
  { slug: "retail", label: "Retail" },
  { slug: "media", label: "Media & Communication" },
  { slug: "travel", label: "Travel & Tourism" },
  { slug: "logistics", label: "Logistic & Transport" },
  { slug: "ngo", label: "NGO & Trust" },
  { slug: "education", label: "Education" },
  { slug: "professional-service", label: "Professional Service" },
  { slug: "startup", label: "Entrepreneurial Startup" },
  { slug: "advertising", label: "Advertising & Branding" },
];
