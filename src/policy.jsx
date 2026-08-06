/* Terms & Waiver page — a starting-point template, not a finished legal
   document. This has NOT been reviewed by an attorney. Before using this for
   a real business: (1) replace every [bracketed] placeholder, (2) confirm
   your state's law on liability waivers for unattended/self-service
   premises, and (3) have an actual lawyer review the final text. Waiver
   enforceability is genuinely state-specific — don't skip this. */

const POLICY_VERSION = "1.0";

function PolicyPage() {
  return (
    <React.Fragment>
      <Nav active="policy" />
      <main className="container policy-wrap">
        <article className="policy-doc">
          <span className="eyebrow">Terms &amp; Waiver</span>
          <h1>The terms, and what you&rsquo;re agreeing to.</h1>
          <p className="policy-version">Version {POLICY_VERSION}</p>

          <p>
            {window.BUSINESS_NAME} is a self-service space: you get in with an
            access code sent to your email, and there&rsquo;s no staff member on
            site during your visit. By booking a pass and checking the waiver
            box, you agree to the terms below.
          </p>

          <h2>Self-service access</h2>
          <p>
            Your access code is generated for your booked time window only and
            is for your use alone &mdash; don&rsquo;t share it or let in anyone
            who hasn&rsquo;t booked their own pass. You&rsquo;re responsible for
            making sure the door is securely closed and locked behind you, both
            when you enter and when you leave, and for anything that happens as
            a result of leaving it unsecured or sharing your code.
          </p>

          <h2>Assumption of risk</h2>
          <p>
            Because {window.BUSINESS_NAME} is unstaffed during self-service
            hours, you use the space at your own risk. This includes ordinary
            premises risks (trips, falls, and use of desks, seating, and other
            equipment) and the risk of being in a building without on-site
            staff. By entering the premises, you voluntarily assume all such
            risks.
          </p>

          <h2>Member conduct &amp; space rules</h2>
          <ol className="policy-rules">
            <li><span className="num">01</span><div><b>Leave it as you found it.</b> Clean up after yourself before you go.</div></li>
            <li><span className="num">02</span><div><b>Report problems.</b> Let us know about anything broken or running low rather than leaving it for the next person.</div></li>
            <li><span className="num">03</span><div><b>No unauthorized guests.</b> Only people who&rsquo;ve booked and paid for their own pass may be on the premises.</div></li>
            <li><span className="num">04</span><div><b>You&rsquo;re responsible for damage.</b> Any damage you cause to the space, its equipment, or another member&rsquo;s property is on you.</div></li>
          </ol>

          <h2>Release of liability</h2>
          <p>
            In exchange for being permitted to use {window.BUSINESS_NAME}, you,
            on behalf of yourself and your heirs and assigns, release and hold
            harmless {window.BUSINESS_NAME}, its owners, employees, and agents
            from any claims, damages, or causes of action arising from your use
            of the self-service premises &mdash; including its unstaffed access
            model &mdash; to the fullest extent permitted by law.
          </p>

          <h2>Indemnification &amp; property damage</h2>
          <p>
            You agree to indemnify and hold harmless {window.BUSINESS_NAME} from
            any claims, losses, or expenses (including reasonable attorneys&rsquo;
            fees) arising from your use of the premises or your access code,
            including claims brought by other members or third parties. You are
            responsible for the cost of repairing or replacing any property you
            damage.
          </p>

          <h2>Medical &amp; emergency care</h2>
          <p>
            If you or anyone else is injured on the premises, you authorize{" "}
            {window.BUSINESS_NAME} to contact emergency services and/or arrange
            medical care as reasonably necessary, at your expense. Because the
            space is unstaffed, you are responsible for initiating that contact
            yourself if needed.
          </p>

          <h2>Electronic acceptance</h2>
          <p>
            Checking the waiver box on the booking page is your electronic
            signature on this agreement and has the same legal effect as a
            handwritten one. By checking that box, you confirm you have read and
            understood these Terms &amp; Waiver, are at least 18 years old, and
            agree to be bound by its terms.
          </p>

          <h2>Governing law &amp; severability</h2>
          <p>
            This waiver is governed by the laws of the State of{" "}
            <em>[Your State]</em>. If any provision is found unenforceable, the
            remaining provisions remain in full effect.
          </p>

          <div className="policy-note">
            <b>This page is a template, not finished legal text.</b> Replace the
            bracketed placeholders and have it reviewed by a lawyer licensed in
            your state before relying on it &mdash; liability-waiver
            enforceability (including for unattended/self-service premises)
            varies significantly by state. Questions about this template?{" "}
            <a href="https://github.com/" target="_blank" rel="noreferrer">See the README</a>.
          </div>

          <p style={{ marginTop: 32 }}>
            <a href="index.html" className="btn btn-primary btn-sm">&larr; Back to booking</a>
          </p>
        </article>
      </main>
      <Footer />
    </React.Fragment>
  );
}

window.PolicyPage = PolicyPage;
