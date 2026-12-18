"use client";

import Script from "next/script";
import { preconnect } from "react-dom";
import { usePathname } from "next/navigation";
import { siteConfig } from "@/lib/site";

// Google Analytics for the public site. It is never loaded in the staff area,
// so no third-party script runs on a page that shows client data.
export default function Analytics() {
  const pathname = usePathname();
  if (pathname.startsWith("/staff")) return null;

  // Warms up the connection to Google's servers. Done here, not in the page head,
  // so the private staff area never contacts them.
  preconnect("https://www.googletagmanager.com");

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${siteConfig.googleAnalyticsId}`}
        strategy="lazyOnload"
      />
      <Script id="google-analytics" strategy="lazyOnload">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${siteConfig.googleAnalyticsId}');
        `}
      </Script>
    </>
  );
}
