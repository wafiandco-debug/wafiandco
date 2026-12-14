import { renderOgCard, ogImageSize, ogImageContentType } from "@/lib/ogCard";

export const alt = "Startup Mentoring Services | WAFI & CO., Chartered Accountants";
export const size = ogImageSize;
export const contentType = ogImageContentType;

export default function Image() {
  return renderOgCard({
    eyebrow: "Startup Mentoring",
    headline: "Mentoring and advisory for startup founders in Kozhikode, Kerala",
    path: "/startup-mentoring",
  });
}
