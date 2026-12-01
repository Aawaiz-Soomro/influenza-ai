import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/home/Navbar";
import { Footer } from "@/components/home/Footer";

type Section = { heading: string; body: string[] };

const PAGES: Record<"privacy" | "terms" | "contact", { title: string; intro: string; sections: Section[] }> = {
  privacy: {
    title: "Privacy",
    intro: "Influenza is a Final Year Project at FAST-NUCES. This page explains what data the platform keeps and why.",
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
    intro: "Influenza is an academic prototype built for a Final Year Project. By using it you agree to these simple terms.",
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
    intro: "Influenza was built by a student team as their Final Year Project at FAST-NUCES.",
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

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export default function InfoPage({ page }: { page: keyof typeof PAGES }) {
  const p = PAGES[page];
  useEffect(() => { document.title = `${p.title} | Influenza`; window.scrollTo(0, 0); }, [p.title]);
  const [active, setActive] = useState(slug(p.sections[0].heading));

  // highlight the section being read in the side index: the last heading that has passed the top third of the
  // screen, and always the last section at the bottom of the page (short pages can't scroll it any higher)
  useEffect(() => {
    const ids = p.sections.map((s) => slug(s.heading));
    const onScroll = () => {
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom) return setActive(ids[ids.length - 1]);
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.3) current = id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, [p]);

  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex flex-col">
      <Navbar />
      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-8 lg:py-14 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[220px_minmax(0,680px)] lg:gap-16">
        <nav className="hidden lg:block sticky top-7 self-start text-sm" aria-label="On this page">
          <p className="text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground mb-3">On this page</p>
          {p.sections.map((s) => (
            <a key={s.heading} href={`#${slug(s.heading)}`}
              className={`block py-1.5 transition-colors ${active === slug(s.heading) ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground"}`}>
              {s.heading}
            </a>
          ))}
          <div className="mt-6 pt-[18px] border-t border-border">
            {(Object.keys(PAGES) as (keyof typeof PAGES)[]).map((k) => (
              <Link key={k} to={`/${k}`}
                className={`block py-1.5 transition-colors ${k === page ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground"}`}>
                {PAGES[k].title}
              </Link>
            ))}
          </div>
        </nav>

        <article>
          <h1 className="font-serif font-medium text-[44px] lg:text-[64px] leading-none tracking-[-0.03em] mb-[18px]">{p.title}</h1>
          <p className="text-[17px] lg:text-[19px] leading-relaxed text-muted-foreground mb-11">{p.intro}</p>
          {p.sections.map((s, i) => (
            <section key={s.heading} id={slug(s.heading)} className="scroll-mt-6 grid grid-cols-[32px_minmax(0,1fr)] lg:grid-cols-[44px_minmax(0,1fr)] py-[26px] border-t border-border">
              <span className="font-serif text-lg text-primary">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <h2 className="font-serif font-medium text-[26px] tracking-[-0.02em] mb-2.5">{s.heading}</h2>
                {s.body.map((t) => <p key={t} className="text-base leading-[1.7] mb-2.5">{t}</p>)}
              </div>
            </section>
          ))}
          <div className="lg:hidden flex flex-wrap gap-x-5 gap-y-2 pt-6 border-t border-border text-sm">
            {(Object.keys(PAGES) as (keyof typeof PAGES)[]).filter((k) => k !== page).map((k) => (
              <Link key={k} to={`/${k}`} className="font-semibold underline underline-offset-4">{PAGES[k].title}</Link>
            ))}
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}
