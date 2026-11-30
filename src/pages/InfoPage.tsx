import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/home/Navbar";
import { Footer } from "@/components/home/Footer";

type Section = { heading: string; body: string[] };

const PAGES: Record<"privacy" | "terms" | "contact", { title: string; intro: string; sections: Section[] }> = {
  privacy: {
    title: "Privacy",
    intro: "MatchEngine is a Final Year Project at FAST-NUCES. This page explains what data the platform keeps and why.",
    sections: [
      {
        heading: "Accounts",
        body: [
          "When you sign up we store your email, name and role (brand or creator), plus the profile details you choose to add.",
          "Passwords are handled by our authentication provider (Supabase) and are never visible to us.",
        ],
      },
      {
        heading: "Creator profiles from research data",
        body: [
          "Most creator profiles come from a public research dataset of Instagram influencers and are marked 'Unclaimed'. They show public statistics only (followers, engagement, category) and no contact details.",
          "Unclaimed profiles are visible only to signed-in users. A creator can claim their profile by signing up with the same Instagram handle and verifying it.",
        ],
      },
      {
        heading: "AI matching",
        body: [
          "To match a brand, our AI reads the brand's public Instagram posts. The analysis is kept only in the server's memory and is not sold or shared.",
        ],
      },
      {
        heading: "Who can see what",
        body: [
          "Requests, bookings and deliverables are visible only to the brand and the creator involved. Reviews are visible to signed-in users.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms of use",
    intro: "MatchEngine is an academic prototype built for a Final Year Project. By using it you agree to these simple terms.",
    sections: [
      {
        heading: "Prototype",
        body: [
          "The platform is provided for demonstration and evaluation. No real payments are processed, and prices shown for unclaimed creators are estimates.",
        ],
      },
      {
        heading: "Fair use",
        body: [
          "Do not impersonate creators or brands, send abusive requests, or try to access data that is not yours. AI matching is limited per account to keep the service available for everyone.",
        ],
      },
      {
        heading: "Content",
        body: [
          "Brands are responsible for their campaign briefs and creators for their deliverables. Reviews must reflect a real completed collaboration.",
        ],
      },
    ],
  },
  contact: {
    title: "Contact",
    intro: "MatchEngine was built by a student team as their Final Year Project at FAST-NUCES.",
    sections: [
      {
        heading: "Questions or feedback",
        body: [
          "For questions about the project, please contact the team through the FAST-NUCES Final Year Project office.",
          "Creators who want their unclaimed profile removed or corrected can sign up and claim it, or ask the team through the same channel.",
        ],
      },
    ],
  },
};

export default function InfoPage({ page }: { page: keyof typeof PAGES }) {
  const p = PAGES[page];
  useEffect(() => { document.title = `${p.title} | MatchEngine`; }, [p.title]);
  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex flex-col">
      <Navbar />
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-12 space-y-8">
        <header className="space-y-2">
          <h1 className="text-3xl md:text-4xl font-bold font-serif">{p.title}</h1>
          <p className="text-muted-foreground">{p.intro}</p>
        </header>
        {p.sections.map((s) => (
          <section key={s.heading} className="space-y-2">
            <h2 className="text-lg font-bold">{s.heading}</h2>
            {s.body.map((t) => (
              <p key={t} className="text-sm text-muted-foreground leading-relaxed">{t}</p>
            ))}
          </section>
        ))}
        <Link to="/" className="inline-block text-sm text-primary underline">Back to home</Link>
      </main>
      <Footer />
    </div>
  );
}
