import React from "react";

const faqs = [
  ["What is a global lead finder?", "A global lead finder helps sales and growth teams discover potential business customers across countries. FlowBot Global Lead Finder turns your target countries and ideal-customer requirements into a research campaign, then organizes discovered leads with source context."],
  ["How can I find B2B leads online?", "Define the businesses you want to reach, choose target countries, and provide a clear SOP or ideal-customer description. FlowBot uses that brief to prepare a campaign and research relevant public business information."],
  ["Can I find business leads by country?", "Yes. You can enter one or more target countries when creating a campaign. Describe the industries, company types, buyer roles, locations, and exclusions that matter to your search."],
  ["What information is included in a lead?", "Depending on what is publicly available and discovered, campaign records can include a business name, country, website, public email, public phone, source name, source URL, research evidence, and lead score. Not every business publishes every contact field."],
  ["Can I export my B2B leads to Excel?", "Yes. Global Lead Finder campaigns support Excel exports for supported lead types. Google Maps and buyer-intent exports are separate where those campaign data are available."],
  ["Do I need an SOP for lead research?", "A clear standard operating procedure improves relevance. Include your product or service, ideal customer profile, target industries, countries, company size, buying signals, exclusions, and the evidence you want collected. You can also use the prompt builder to prepare an SOP with ChatGPT."],
  ["Does FlowBot guarantee verified email addresses?", "No. FlowBot does not guarantee that every discovered email or phone number is valid or current. Treat public contact details as research leads and verify them before outreach."],
  ["Can I pause or resume a lead research campaign?", "Campaigns can be paused, resumed, or stopped from the Global Lead Finder workspace. Saved leads remain available when research is stopped."],
  ["Is Global Lead Finder suitable for small businesses and agencies?", "It can support founders, sales teams, agencies, consultants, recruiters, and small businesses that need to research potential business customers across markets. Lead quality depends on the clarity of the target profile and available public evidence."],
  ["How much does Global Lead Finder cost?", "FlowBot uses prepaid lead credits for Global Lead Finder. Available credit packs and current pricing are shown inside the product before purchase."],
];

const searchGroups = [
  { title: "1–2 word searches", terms: ["Lead generation", "Lead finder", "Business leads", "Sales leads", "B2B leads"] },
  { title: "3–4 word searches", terms: ["Global lead finder", "Business lead finder", "B2B lead generation", "Find business leads", "Lead research tool"] },
  { title: "5–6 word searches", terms: ["Find B2B leads online", "Business leads by country", "Global business lead research", "B2B prospecting research tool", "Find companies and contacts"] },
  { title: "7–8 word searches", terms: ["Find qualified business leads across countries", "Research companies for B2B sales outreach", "Find potential customers in target markets", "Build a repeatable B2B lead research process"] },
  { title: "9–10 word searches", terms: ["Find relevant B2B business leads in multiple countries", "Research potential customers for my product or service", "Discover companies that match my ideal customer profile", "Create a country specific business lead generation campaign"] },
];

export default function GlobalLeadLanding() {
  React.useEffect(() => {
    document.title = "Global Lead Finder | B2B Business Lead Generation Tool – FlowBot";
    const description = "Find and research B2B business leads across countries with FlowBot Global Lead Finder. Define your ideal customers, launch research campaigns, review source evidence and export leads.";
    const setMeta = (selector, attr, value) => {
      let el = document.head.querySelector(selector);
      if (!el) { el = document.createElement("meta"); document.head.appendChild(el); }
      el.setAttribute(attr, value);
    };
    setMeta('meta[name="description"]', "name", "description");
    document.head.querySelector('meta[name="description"]')?.setAttribute("content", description);
    setMeta('meta[name="robots"]', "name", "robots");
    document.head.querySelector('meta[name="robots"]')?.setAttribute("content", "index, follow, max-image-preview:large");
    setMeta('meta[property="og:type"]', "property", "og:type");
    document.head.querySelector('meta[property="og:type"]')?.setAttribute("content", "website");
    setMeta('meta[property="og:title"]', "property", "og:title");
    document.head.querySelector('meta[property="og:title"]')?.setAttribute("content", document.title);
    setMeta('meta[property="og:description"]', "property", "og:description");
    document.head.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
    setMeta('meta[property="og:url"]', "property", "og:url");
    document.head.querySelector('meta[property="og:url"]')?.setAttribute("content", "https://flochatbot.com/global-lead-finder");
    setMeta('meta[name="twitter:card"]', "name", "twitter:card");
    document.head.querySelector('meta[name="twitter:card"]')?.setAttribute("content", "summary_large_image");
    setMeta('meta[name="twitter:title"]', "name", "twitter:title");
    document.head.querySelector('meta[name="twitter:title"]')?.setAttribute("content", document.title);
    setMeta('meta[name="twitter:description"]', "name", "twitter:description");
    document.head.querySelector('meta[name="twitter:description"]')?.setAttribute("content", description);
    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) { canonical = document.createElement("link"); canonical.rel = "canonical"; document.head.appendChild(canonical); }
    canonical.href = "https://flochatbot.com/global-lead-finder";
    const schema = [
      { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "FlowBot Global Lead Finder", applicationCategory: "BusinessApplication", operatingSystem: "Web", url: "https://flochatbot.com/global-lead-finder", description, featureList: ["Country-based B2B lead research campaigns", "Ideal customer profile and SOP-guided research", "Public business contact and source evidence review", "Campaign progress controls", "Excel lead exports"] },
      { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map(([name, answer]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text: answer } })) },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "FlowBot", item: "https://flochatbot.com/" }, { "@type": "ListItem", position: 2, name: "Global Lead Finder", item: "https://flochatbot.com/global-lead-finder" }] }
    ];
    const scripts = schema.map((item, index) => {
      let node = document.getElementById("global-lead-schema-" + index);
      if (!node) { node = document.createElement("script"); node.type = "application/ld+json"; node.id = "global-lead-schema-" + index; document.head.appendChild(node); }
      node.textContent = JSON.stringify(item);
      return node;
    });
    document.documentElement.classList.add("flowbot-global-lead-landing");
    return () => { document.documentElement.classList.remove("flowbot-global-lead-landing"); scripts.forEach(node => node.remove()); };
  }, []);

  return <div className="glf-landing">
    <style>{`
      .flowbot-global-lead-landing #app-seo-content{display:none!important}
      .glf-landing{--ink:#10251b;--muted:#607469;--green:#08794c;--mint:#dff8e9;--line:#e3eee7;--paper:#f7fbf8;color:var(--ink);background:#fff;font-family:Inter,Sora,system-ui,-apple-system,sans-serif;line-height:1.65}
      .glf-landing *{box-sizing:border-box}
      .glf-wrap{width:min(1160px,calc(100% - 40px));margin:0 auto}
      .glf-nav{height:76px;display:flex;align-items:center;justify-content:space-between;gap:24px}
      .glf-brand{display:flex;align-items:center;gap:10px;color:var(--ink);font-weight:900;font-size:20px;text-decoration:none;letter-spacing:-.7px}
      .glf-brand-mark{width:34px;height:34px;border-radius:11px;background:linear-gradient(145deg,#16a36b,#075b3c);display:grid;place-items:center;color:#fff;box-shadow:0 7px 18px #08794c33}
      .glf-navlinks{display:flex;gap:26px;align-items:center}
      .glf-navlinks a{color:#52675b;text-decoration:none;font-size:13px;font-weight:700}
      .glf-navlinks a:hover{color:var(--green)}
      .glf-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;border-radius:12px;padding:13px 19px;font-size:13px;font-weight:850;text-decoration:none;transition:transform .2s,box-shadow .2s,background .2s}
      .glf-btn:hover{transform:translateY(-2px)}
      .glf-btn-primary{background:#08794c;color:#fff;box-shadow:0 10px 24px #08794c2b}
      .glf-btn-primary:hover{background:#06623e;box-shadow:0 14px 28px #08794c38}
      .glf-btn-light{background:#fff;color:#08794c;border:1px solid #dcebe1}
      .glf-hero{position:relative;overflow:hidden;padding:72px 0 68px;background:radial-gradient(circle at 82% 18%,#1b9b6b 0,transparent 28%),linear-gradient(120deg,#082f20,#07583b 65%,#08794c);color:#fff}
      .glf-hero:after{content:"";position:absolute;width:520px;height:520px;border:1px solid #ffffff18;border-radius:50%;right:-170px;top:-280px;box-shadow:0 0 0 55px #ffffff08,0 0 0 110px #ffffff05;pointer-events:none}
      .glf-hero-grid{position:relative;z-index:1;display:grid;grid-template-columns:1.12fr .88fr;gap:48px;align-items:center}
      .glf-eyebrow{display:inline-flex;align-items:center;gap:8px;border:1px solid #ffffff36;background:#ffffff12;border-radius:999px;padding:7px 12px;color:#d6f8e4;font-size:10px;font-weight:850;letter-spacing:1.5px;text-transform:uppercase}
      .glf-eyebrow i{width:7px;height:7px;border-radius:50%;background:#8ef0b5;box-shadow:0 0 12px #8ef0b5}
      .glf-hero h1{font-size:clamp(38px,5.2vw,62px);line-height:1.07;letter-spacing:-2.5px;margin:20px 0 18px;max-width:720px}
      .glf-hero-copy{font-size:17px;line-height:1.8;color:#d8eee2;max-width:660px;margin:0 0 26px}
      .glf-hero-actions{display:flex;gap:12px;flex-wrap:wrap}
      .glf-proof{display:flex;gap:18px;flex-wrap:wrap;margin-top:28px;color:#d5eee0;font-size:11px;font-weight:650}
      .glf-proof span{display:flex;align-items:center;gap:7px}
      .glf-proof b{color:#a6f3c5}
      .glf-preview{padding:17px;border:1px solid #ffffff30;border-radius:22px;background:linear-gradient(145deg,#ffffff20,#ffffff0b);box-shadow:0 28px 80px #001c124d;backdrop-filter:blur(12px);transform:rotate(1deg)}
      .glf-preview-top{display:flex;align-items:center;justify-content:space-between;padding:3px 3px 14px;color:#e6fff0;font-size:11px;font-weight:800}
      .glf-preview-dots{display:flex;gap:5px}.glf-preview-dots i{width:6px;height:6px;background:#a3f1c1;border-radius:50%}
      .glf-preview-card{background:#fff;border-radius:14px;padding:16px;color:var(--ink);margin:8px 0}
      .glf-preview-label{font-size:9px;color:#72877b;font-weight:850;letter-spacing:1px;text-transform:uppercase}
      .glf-preview-title{font-size:16px;font-weight:900;margin:5px 0 12px}
      .glf-preview-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-top:1px solid #edf2ee;font-size:10px}
      .glf-preview-tag{padding:4px 8px;border-radius:999px;background:#e5f8ed;color:#08794c;font-weight:850}
      .glf-preview-bars{display:flex;gap:5px;margin-top:12px}.glf-preview-bars i{height:5px;flex:1;border-radius:10px;background:#c7efd7}.glf-preview-bars i:first-child{background:#08794c}
      .glf-strip{border-bottom:1px solid var(--line);background:#fff}
      .glf-strip-inner{display:flex;justify-content:space-between;gap:18px;flex-wrap:wrap;padding:18px 0;color:#657a6d;font-size:11px;font-weight:750}
      .glf-strip strong{color:#173b29}
      .glf-section{padding:76px 0}
      .glf-section-soft{background:var(--paper)}
      .glf-kicker{font-size:10px;color:var(--green);font-weight:900;letter-spacing:1.6px;text-transform:uppercase}
      .glf-section h2{font-size:clamp(28px,3.4vw,40px);letter-spacing:-1.3px;line-height:1.18;margin:10px 0 14px;color:#10291c}
      .glf-intro{font-size:15px;color:var(--muted);max-width:760px;margin:0;line-height:1.85}
      .glf-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:32px}
      .glf-card{background:#fff;border:1px solid var(--line);border-radius:17px;padding:23px;box-shadow:0 8px 24px #10251b08}
      .glf-card-icon{width:42px;height:42px;border-radius:13px;background:#e7f8ee;color:#08794c;display:grid;place-items:center;font-size:20px;margin-bottom:16px}
      .glf-card h3{font-size:16px;margin:0 0 8px;letter-spacing:-.2px}
      .glf-card p{font-size:13px;line-height:1.8;color:var(--muted);margin:0}
      .glf-steps{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-top:32px}
      .glf-step{padding:24px;border-radius:17px;background:#fff;border:1px solid var(--line)}
      .glf-step-no{font-size:11px;font-weight:900;color:#08794c;letter-spacing:1px}
      .glf-step h3{font-size:17px;margin:10px 0 7px}.glf-step p{font-size:13px;color:var(--muted);line-height:1.8;margin:0}
      .glf-two{display:grid;grid-template-columns:1fr 1fr;gap:40px;align-items:center;margin-top:34px}
      .glf-checks{display:grid;gap:13px;margin-top:22px}
      .glf-check{display:flex;gap:11px;align-items:flex-start;color:#425b4c;font-size:13px}
      .glf-check b{display:block;color:#173b29;font-size:13px}
      .glf-check i{width:22px;height:22px;flex:0 0 22px;border-radius:50%;display:grid;place-items:center;background:#e4f7eb;color:#08794c;font-style:normal;font-weight:900}
      .glf-export-box{background:linear-gradient(145deg,#effaf3,#fff);border:1px solid #dcefe2;border-radius:22px;padding:28px}
      .glf-export-sheet{border:1px solid #dce9df;background:#fff;border-radius:12px;overflow:hidden;margin-top:18px}
      .glf-export-sheet div{display:grid;grid-template-columns:1.2fr 1fr 1fr;padding:10px 12px;border-bottom:1px solid #edf2ee;font-size:10px;color:#536b5d;gap:10px}
      .glf-export-sheet div:first-child{background:#e8f7ed;color:#08794c;font-weight:900}
      .glf-use-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:30px}
      .glf-use{border:1px solid var(--line);border-radius:13px;padding:17px;background:#fff;font-size:12px;font-weight:800;color:#31523e}
      .glf-query-groups{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-top:30px}
      .glf-query-group{padding:20px;border:1px solid var(--line);border-radius:15px;background:#fff}
      .glf-query-group h3{font-size:12px;margin:0 0 12px;color:#08794c}
      .glf-chips{display:flex;flex-wrap:wrap;gap:8px}
      .glf-chip{padding:7px 10px;border-radius:999px;background:#f0f8f3;border:1px solid #e0eee5;color:#496456;font-size:11px;font-weight:650}
      .glf-faq{max-width:850px;margin-top:30px}
      .glf-faq details{border:1px solid var(--line);border-radius:13px;padding:17px 19px;background:#fff;margin:10px 0}
      .glf-faq summary{cursor:pointer;list-style:none;font-size:14px;font-weight:850;color:#173b29;display:flex;justify-content:space-between;gap:15px}
      .glf-faq summary::-webkit-details-marker{display:none}.glf-faq summary:after{content:"+";color:#08794c;font-size:20px;line-height:1}
      .glf-faq details[open] summary:after{content:"−"}
      .glf-faq p{font-size:13px;line-height:1.8;color:var(--muted);margin:12px 0 0}
      .glf-final{padding:65px 0;background:linear-gradient(120deg,#082f20,#08794c);color:#fff;text-align:center}
      .glf-final h2{color:#fff;max-width:760px;margin:0 auto 12px}.glf-final p{color:#d8eee2;font-size:14px;max-width:680px;margin:0 auto 24px}
      .glf-footer{padding:24px 0;background:#062719;color:#b7d3c2;font-size:11px}
      .glf-footer-inner{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:center}
      .glf-footer a{color:#d7f6e3;text-decoration:none}
      @media(max-width:900px){.glf-hero-grid{grid-template-columns:1fr;gap:32px}.glf-preview{max-width:560px}.glf-grid3{grid-template-columns:repeat(2,1fr)}.glf-use-grid{grid-template-columns:repeat(2,1fr)}}
      @media(max-width:620px){.glf-wrap{width:min(100% - 30px,1160px)}.glf-nav{height:66px}.glf-navlinks{display:none}.glf-hero{padding:54px 0}.glf-hero h1{letter-spacing:-1.5px}.glf-hero-copy{font-size:15px}.glf-section{padding:54px 0}.glf-grid3,.glf-steps,.glf-two,.glf-query-groups{grid-template-columns:1fr}.glf-use-grid{grid-template-columns:repeat(2,1fr)}.glf-strip-inner{gap:10px}.glf-card{padding:19px}}
    `}</style>
    <header className="glf-wrap glf-nav">
      <a className="glf-brand" href="/" aria-label="FlowBot home"><span className="glf-brand-mark">F</span>FlowBot</a>
      <nav className="glf-navlinks" aria-label="Main navigation"><a href="#features">Features</a><a href="#how-it-works">How it works</a><a href="#use-cases">Use cases</a><a href="#faqs">FAQs</a></nav>
      <a className="glf-btn glf-btn-primary" href="/app#lead-finder">Open lead finder <span>→</span></a>
    </header>
    <main>
      <section className="glf-hero">
        <div className="glf-wrap glf-hero-grid">
          <div>
            <span className="glf-eyebrow"><i/> B2B SALES INTELLIGENCE · FLOWBOT</span>
            <h1>Find Better B2B Leads Across Global Markets</h1>
            <p className="glf-hero-copy">Turn your ideal customer profile into a focused business lead research campaign. Choose target countries, describe the companies you want to reach, review public-source evidence and organize relevant prospects in one workspace.</p>
            <div className="glf-hero-actions"><a className="glf-btn glf-btn-primary" href="/app#lead-finder">Start finding business leads <span>→</span></a><a className="glf-btn glf-btn-light" href="#how-it-works">See how it works</a></div>
            <div className="glf-proof"><span><b>✓</b> Country-based campaigns</span><span><b>✓</b> SOP-guided research</span><span><b>✓</b> Excel exports</span></div>
          </div>
          <div className="glf-preview" aria-label="Illustration of a lead research campaign dashboard">
            <div className="glf-preview-top"><span>GLOBAL LEAD RESEARCH</span><span className="glf-preview-dots"><i/><i/><i/></span></div>
            <div className="glf-preview-card"><div className="glf-preview-label">Campaign brief</div><div className="glf-preview-title">Your ideal customer profile</div><div className="glf-preview-row"><span>Target markets</span><b>India · USA · UK</b></div><div className="glf-preview-row"><span>Research approach</span><b>Evidence-led SOP</b></div><div className="glf-preview-row"><span>Campaign status</span><span className="glf-preview-tag">Ready to run</span></div><div className="glf-preview-bars"><i/><i/><i/><i/><i/></div></div>
            <div className="glf-preview-card"><div className="glf-preview-label">Lead record preview</div><div className="glf-preview-row"><b>Business profile</b><span className="glf-preview-tag">Source linked</span></div><div className="glf-preview-row"><span>Website · public contact · evidence</span><b>↗</b></div></div>
          </div>
        </div>
      </section>
      <div className="glf-strip"><div className="glf-wrap glf-strip-inner"><span><strong>Built for:</strong> founders & sales teams</span><span>Agencies & consultants</span><span>Market researchers</span><span>Business development teams</span></div></div>
      <section className="glf-section" id="features"><div className="glf-wrap">
        <div className="glf-kicker">A smarter research workflow</div><h2>A business lead finder built around your ideal customer</h2><p className="glf-intro">A useful lead list starts with a clear definition of who you want to reach. FlowBot helps structure the research brief first, then keeps campaign discovery, evidence and saved prospects together.</p>
        <div className="glf-grid3">
          <article className="glf-card"><div className="glf-card-icon">◎</div><h3>Country-based lead research</h3><p>Run campaigns for one or more target countries. Specify markets, industries, business types, company size and location preferences in your brief.</p></article>
          <article className="glf-card"><div className="glf-card-icon">⌕</div><h3>SOP and ICP-led discovery</h3><p>Use a standard operating procedure and ideal customer profile to guide the research. Add buying signals, exclusions and the exact evidence that makes a prospect relevant.</p></article>
          <article className="glf-card"><div className="glf-card-icon">▤</div><h3>Public-source lead details</h3><p>Review discovered business names, websites, publicly available contact details, source URLs and research evidence where available.</p></article>
          <article className="glf-card"><div className="glf-card-icon">↻</div><h3>Campaign controls</h3><p>Prepare and launch research, check progress, pause a running campaign, resume a paused campaign or stop work while keeping saved leads.</p></article>
          <article className="glf-card"><div className="glf-card-icon">⇩</div><h3>Export leads to Excel</h3><p>Take campaign results into your existing sales workflow with supported Excel exports for discovered leads and specialized research datasets.</p></article>
          <article className="glf-card"><div className="glf-card-icon">✦</div><h3>Build a better research SOP</h3><p>Draft a detailed lead research SOP with the built-in prompt builder, then use the resulting instructions to define a repeatable campaign.</p></article>
        </div>
      </div></section>
      <section className="glf-section glf-section-soft" id="how-it-works"><div className="glf-wrap">
        <div className="glf-kicker">From brief to prospects</div><h2>How to find B2B leads with FlowBot</h2><p className="glf-intro">Start with the customer you want, not a generic list. A focused brief makes it easier to judge whether a discovered business belongs in your pipeline.</p>
        <div className="glf-steps">
          <article className="glf-step"><span className="glf-step-no">STEP 01</span><h3>Define your target market</h3><p>Enter countries and describe your ideal companies, industries, buyer roles, size range, location, buying triggers and exclusions.</p></article>
          <article className="glf-step"><span className="glf-step-no">STEP 02</span><h3>Prepare and run the campaign</h3><p>Use your SOP to create a campaign, prepare its research plan and start discovery. Monitor progress from your campaign workspace.</p></article>
          <article className="glf-step"><span className="glf-step-no">STEP 03</span><h3>Review and export prospects</h3><p>Inspect saved business details and their source context. Export supported campaign results to Excel for review and next steps.</p></article>
        </div>
      </div></section>
      <section className="glf-section" id="lead-data"><div className="glf-wrap glf-two">
        <div><div className="glf-kicker">Evidence over guesswork</div><h2>Research context matters as much as the contact</h2><p className="glf-intro">A company name alone is not enough to qualify a prospect. Keep the source and evidence close to each lead so your team can review why it was discovered and decide what to do next.</p>
          <div className="glf-checks"><div className="glf-check"><i>✓</i><span><b>Business identity</b>Business name and target country where identified.</span></div><div className="glf-check"><i>✓</i><span><b>Public contact context</b>Website, public email or phone when present in available sources.</span></div><div className="glf-check"><i>✓</i><span><b>Source traceability</b>Source name, source URL and research evidence for review.</span></div><div className="glf-check"><i>✓</i><span><b>Lead organization</b>Saved campaign results, lead score and export workflow.</span></div></div>
        </div>
        <div className="glf-export-box"><div className="glf-kicker">Campaign export</div><h3 style={{fontSize:21,margin:"8px 0"}}>Take your research with you</h3><p style={{fontSize:13,color:"#607469",margin:0}}>Export supported campaign records and continue reviewing them in your team's spreadsheet workflow.</p><div className="glf-export-sheet"><div><span>Business</span><span>Website</span><span>Source</span></div><div><span>Example company</span><span>example.com</span><span>Public page</span></div><div><span>Target account</span><span>company.site</span><span>Directory</span></div><div><span>Potential buyer</span><span>business.co</span><span>Company page</span></div></div><p style={{fontSize:10,color:"#82958a",margin:"12px 0 0"}}>Illustrative layout only. Actual fields depend on publicly available source data.</p></div>
      </div></section>
      <section className="glf-section glf-section-soft" id="use-cases"><div className="glf-wrap">
        <div className="glf-kicker">Who uses a lead finder?</div><h2>Find potential customers for the market you serve</h2><p className="glf-intro">Build research campaigns around a specific commercial goal, whether you are entering a new geography or building a focused prospect list for your next sales conversation.</p>
        <div className="glf-use-grid"><div className="glf-use">B2B sales prospecting</div><div className="glf-use">Startup customer discovery</div><div className="glf-use">Agency client research</div><div className="glf-use">Market expansion research</div><div className="glf-use">Small business lead generation</div><div className="glf-use">Business development</div><div className="glf-use">Industry and account research</div><div className="glf-use">Consultant prospect research</div></div>
      </div></section>
      <section className="glf-section" id="search-intents"><div className="glf-wrap">
        <div className="glf-kicker">Explore lead research topics</div><h2>From broad lead generation searches to specific buying needs</h2><p className="glf-intro">People search for prospecting tools in different ways. This page explains the core use case behind broad terms as well as detailed searches about finding, qualifying and researching business prospects.</p>
        <div className="glf-query-groups">{searchGroups.map(group=><div className="glf-query-group" key={group.title}><h3>{group.title}</h3><div className="glf-chips">{group.terms.map(term=><span className="glf-chip" key={term}>{term}</span>)}</div></div>)}</div>
      </div></section>
      <section className="glf-section glf-section-soft" id="faqs"><div className="glf-wrap">
        <div className="glf-kicker">Frequently asked questions</div><h2>Global Lead Finder FAQs</h2><p className="glf-intro">Straight answers about B2B lead research, public business information, campaign controls and exports.</p>
        <div className="glf-faq">{faqs.map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
      </div></section>
      <section className="glf-final"><div className="glf-wrap"><h2>Ready to research your next market?</h2><p>Define your ideal customer, choose your target countries and create a focused business lead research campaign with FlowBot.</p><a className="glf-btn glf-btn-light" href="/app#lead-finder">Open Global Lead Finder <span>→</span></a></div></section>
    </main>
    <footer className="glf-footer"><div className="glf-wrap glf-footer-inner"><span>© {new Date().getFullYear()} FlowBot. Global business lead research.</span><span><a href="/">FlowBot home</a> · <a href="/app#lead-finder">Open lead finder</a> · <a href="/billing">Pricing</a></span></div></footer>
  </div>;
}
