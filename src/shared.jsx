/* Shared UI for the booking template. Minimal on purpose — swap in your
   own branding, nav links, and footer content for a real site. */

// Change this one constant to your business's name — it's used here and
// referenced from book.jsx / policy.jsx via window.BUSINESS_NAME.
const BUSINESS_NAME = "Your Business";
window.BUSINESS_NAME = BUSINESS_NAME;

const Nav = ({ active }) => (
  <header className="nav">
    <div className="nav-inner">
      <a href="/" className="brand">
        <span className="brand-text">{BUSINESS_NAME}</span>
      </a>
      <nav className="nav-links" aria-label="Primary">
        <a href="policy.html" className={active === "policy" ? "active" : ""}>Terms &amp; Waiver</a>
      </nav>
    </div>
  </header>
);

const Footer = () => (
  <footer className="container" style={{ padding: "40px var(--gutter)", borderTop: "1px solid var(--rule)", marginTop: 40 }}>
    <p style={{ fontSize: 13, color: "var(--ink-mute)" }}>
      &copy; {new Date().getFullYear()} {BUSINESS_NAME}
    </p>
  </footer>
);

Object.assign(window, { BUSINESS_NAME, Nav, Footer });
