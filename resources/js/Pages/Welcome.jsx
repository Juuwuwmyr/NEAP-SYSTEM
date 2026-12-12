import { Head, Link } from '@inertiajs/react';

export default function Welcome({ auth }) {
    return (
        <>
            <Head title="E-NEAP – Naujan Educational Assistance Program" />
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
                *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
                html, body { font-family: 'Inter', sans-serif; background: #fff; }

                /* ─── NAVBAR ─── */
                .navbar {
                    background: #fff;
                    box-shadow: 0 1px 4px rgba(0,0,0,0.08);
                    position: sticky;
                    top: 0;
                    z-index: 200;
                }
                .navbar-inner {
                    max-width: 1200px;
                    margin: 0 auto;
                    padding: 0 40px;
                    height: 62px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                }
                .nav-logo {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    text-decoration: none;
                }
                .nav-logo-icon {
                    width: 36px; height: 36px;
                    background: #1a2e5a;
                    border-radius: 7px;
                    display: flex; align-items: center; justify-content: center;
                }
                .nav-logo-icon img { width: 20px; height: 20px; filter: invert(1); }
                .nav-logo-icon svg { width: 20px; height: 20px; fill: #fff; }
                .brand-name  { font-weight: 800; font-size: 15px; color: #1a2e5a; line-height: 1.2; }
                .brand-sub   { font-size: 9.5px; color: #888; line-height: 1.2; }

                .nav-links { display: flex; align-items: center; gap: 32px; }
                .nav-links a {
                    font-size: 13.5px; font-weight: 500; color: #444;
                    text-decoration: none;
                }
                .nav-links a:hover { color: #1a2e5a; }
                .nav-links a.active {
                    color: #c0392b; font-weight: 600;
                    border-bottom: 2px solid #c0392b;
                    padding-bottom: 1px;
                }

                .nav-btns { display: flex; gap: 10px; align-items: center; }
                .btn-signin {
                    padding: 7px 20px;
                    border: 1.5px solid #ccc;
                    border-radius: 6px;
                    font-size: 13px; font-weight: 600; color: #333;
                    background: #fff; text-decoration: none;
                    transition: border-color .2s;
                }
                .btn-signin:hover { border-color: #1a2e5a; color: #1a2e5a; }
                .btn-applynow {
                    padding: 7px 20px;
                    background: #c0392b;
                    border-radius: 6px;
                    font-size: 13px; font-weight: 600; color: #fff;
                    text-decoration: none;
                    transition: background .2s;
                }
                .btn-applynow:hover { background: #a93226; }

                /* ─── HERO ─── */
                .hero {
                    position: relative;
                    background: #f0f2f5;
                    overflow: hidden;
                    min-height: 500px;
                    display: flex;
                    align-items: center;
                }

                /* Graduation photo — fills the right 55% */
                .hero-photo-bg {
                    position: absolute;
                    top: 0; right: 0;
                    width: 56%;
                    height: 100%;
                    z-index: 0;
                }
                .hero-photo-bg img {
                    width: 100%; height: 100%;
                    object-fit: cover;
                    object-position: center 20%;
                }
                /* fade left edge of photo into bg */
                .hero-photo-bg::before {
                    content: '';
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(to right, #f0f2f5 0%, rgba(240,242,245,0.3) 40%, transparent 100%);
                    z-index: 1;
                }

                /*
                 * Red diagonal — large, starts around 42% from left
                 * skewed so its left edge is higher than right
                 */
                .shape-red {
                    position: absolute;
                    top: -80px;
                    right: 90px;
                    width: 380px;
                    height: 140%;
                    background: #c0392b;
                    transform: skewX(-14deg);
                    z-index: 2;
                    opacity: 0.97;
                }

                /* Navy shape — sits to the right of red */
                .shape-navy {
                    position: absolute;
                    top: -80px;
                    right: -60px;
                    width: 260px;
                    height: 140%;
                    background: #1a2e5a;
                    transform: skewX(-14deg);
                    z-index: 3;
                }

                /* Hero inner layout */
                .hero-inner {
                    position: relative;
                    z-index: 10;
                    max-width: 1200px;
                    width: 100%;
                    margin: 0 auto;
                    padding: 60px 40px;
                    display: flex;
                    align-items: center;
                    gap: 0;
                }

                /* ─── LEFT CONTENT ─── */
                .hero-left {
                    flex: 0 0 460px;
                    max-width: 460px;
                }

                .badge-portal {
                    display: inline-flex;
                    align-items: center;
                    gap: 7px;
                    background: #c0392b;
                    color: #fff;
                    font-size: 11.5px;
                    font-weight: 600;
                    padding: 5px 15px;
                    border-radius: 20px;
                    margin-bottom: 20px;
                }
                .badge-portal .dot {
                    width: 6px; height: 6px;
                    background: rgba(255,255,255,0.8);
                    border-radius: 50%;
                }

                .hero-title {
                    font-size: 46px;
                    font-weight: 900;
                    line-height: 1.1;
                    color: #1a2e5a;
                    margin-bottom: 18px;
                    letter-spacing: -0.5px;
                }
                .hero-title .red { color: #c0392b; display: block; }

                .hero-desc {
                    font-size: 14.5px;
                    color: #555;
                    line-height: 1.7;
                    margin-bottom: 30px;
                    max-width: 400px;
                }

                .hero-cta {
                    display: flex;
                    gap: 14px;
                    margin-bottom: 30px;
                    flex-wrap: wrap;
                }
                .cta-start {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    background: #c0392b;
                    color: #fff;
                    padding: 13px 26px;
                    border-radius: 7px;
                    font-size: 14px; font-weight: 700;
                    text-decoration: none;
                    box-shadow: 0 4px 16px rgba(192,57,43,0.3);
                    transition: background .2s;
                }
                .cta-start:hover { background: #a93226; }
                .cta-signin {
                    display: inline-flex;
                    align-items: center;
                    padding: 13px 26px;
                    border-radius: 7px;
                    border: 2px solid #1a2e5a;
                    font-size: 14px; font-weight: 700;
                    color: #1a2e5a;
                    text-decoration: none;
                    transition: background .2s;
                }
                .cta-signin:hover { background: rgba(26,46,90,0.05); }

                .trust-row {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 18px;
                }
                .trust-item {
                    display: flex;
                    align-items: center;
                    gap: 5px;
                    font-size: 11.5px;
                    color: #666;
                    font-weight: 500;
                }
                .trust-item svg { width: 13px; height: 13px; flex-shrink: 0; }

                /* ─── PHONE AREA ─── */
                .hero-right {
                    flex: 1;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    position: relative;
                }

                .phone-container {
                    position: relative;
                    width: 260px;
                    animation: floatPhone 3.5s ease-in-out infinite;
                }
                .phone-container img.phone-img {
                    width: 100%;
                    display: block;
                    filter: drop-shadow(0 20px 40px rgba(0,0,0,0.4));
                }

                @keyframes floatPhone {
                    0%,100% { transform: translateY(0px); }
                    50%      { transform: translateY(-14px); }
                }

                /* ── Floating UI cards ── */
                .fc {
                    position: absolute;
                    background: #fff;
                    border-radius: 10px;
                    box-shadow: 0 6px 24px rgba(0,0,0,0.14);
                }

                /* Status: Verified — top right */
                .fc-verified {
                    top: 30px;
                    right: -100px;
                    padding: 8px 14px;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 12px;
                    font-weight: 700;
                    color: #222;
                    white-space: nowrap;
                    animation: fb1 3.5s ease-in-out infinite 0.3s;
                }
                .fc-verified .green-dot {
                    width: 10px; height: 10px;
                    background: #27ae60; border-radius: 50%;
                }
                .fc-verified .green-text { color: #27ae60; }

                /* Application Portal — bottom left of phone */
                .fc-portal {
                    bottom: 110px;
                    left: -120px;
                    padding: 10px 14px;
                    min-width: 158px;
                    animation: fb2 3.5s ease-in-out infinite 0.7s;
                }
                .fc-portal .p-title {
                    font-size: 11.5px; font-weight: 700; color: #1a2e5a; margin-bottom: 3px;
                }
                .fc-portal .p-sub {
                    font-size: 10px; color: #777; line-height: 1.5;
                }
                .fc-portal .track-btn {
                    display: block;
                    margin-top: 7px;
                    background: #c0392b;
                    color: #fff;
                    text-align: center;
                    font-size: 10.5px;
                    font-weight: 700;
                    padding: 5px 0;
                    border-radius: 5px;
                    border: none;
                    cursor: pointer;
                    width: 100%;
                }

                /* Notifications row — bottom-left, below portal */
                .fc-notif {
                    bottom: 36px;
                    left: -110px;
                    padding: 7px 12px;
                    display: flex;
                    align-items: flex-start;
                    gap: 7px;
                    min-width: 180px;
                    animation: fb2 3.5s ease-in-out infinite 1.1s;
                }
                .fc-notif .n-title {
                    font-size: 10.5px; font-weight: 700; color: #333;
                }
                .fc-notif .n-sub {
                    font-size: 9.5px; color: #999; margin-top: 1px;
                }

                /* Application Received — bottom right */
                .fc-received {
                    bottom: 36px;
                    right: -120px;
                    padding: 8px 14px;
                    background: #1a2e5a;
                    display: flex;
                    align-items: center;
                    gap: 7px;
                    font-size: 11.5px;
                    font-weight: 700;
                    color: #fff;
                    white-space: nowrap;
                    animation: fb1 3.5s ease-in-out infinite 1.5s;
                }
                .fc-received .red-dot {
                    width: 8px; height: 8px;
                    background: #e74c3c; border-radius: 50%;
                }

                @keyframes fb1 {
                    0%,100% { transform: translateY(0); }
                    50%      { transform: translateY(-8px); }
                }
                @keyframes fb2 {
                    0%,100% { transform: translateY(0); }
                    50%      { transform: translateY(-6px); }
                }
            `}</style>

            {/* ══════════ NAVBAR ══════════ */}
            <nav className="navbar">
                <div className="navbar-inner">
                    {/* Logo */}
                    <a href="#" className="nav-logo">
                        <div className="nav-logo-icon">
                            <svg viewBox="0 0 24 24">
                                <path d="M12 3L1 9l11 6 9-4.91V17h2V9L12 3zM5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82z"/>
                            </svg>
                        </div>
                        <div>
                            <div className="brand-name">E-NEAP</div>
                            <div className="brand-sub">Naujan Educational Assistance Program</div>
                        </div>
                    </a>

                    {/* Links */}
                    <div className="nav-links">
                        <a href="#">About</a>
                        <a href="#" className="active">Features</a>
                        <a href="#">How It Works</a>
                        <a href="#">For Staff</a>
                        <a href="#">FAQs</a>
                    </div>

                    {/* Buttons */}
                    <div className="nav-btns">
                        {auth?.user ? (
                            <Link href={route('dashboard')} className="btn-applynow">Dashboard</Link>
                        ) : (
                            <>
                                <Link href={route('login')}    className="btn-signin">Sign In</Link>
                                <Link href={route('register')} className="btn-applynow">Apply Now</Link>
                            </>
                        )}
                    </div>
                </div>
            </nav>

            {/* ══════════ HERO ══════════ */}
            <section className="hero">

                {/* Graduation photo */}
                <div className="hero-photo-bg">
                    <img
                        src="https://images.unsplash.com/photo-1523050854058-8df90110c9f1?w=1000&q=80"
                        alt="Graduation"
                    />
                </div>

                {/* Diagonal shapes */}
                <div className="shape-red" />
                <div className="shape-navy" />

                <div className="hero-inner">

                    {/* ── LEFT ── */}
                    <div className="hero-left">
                        <div className="badge-portal">
                            <span className="dot"/>
                            Official Online Application Portal
                        </div>

                        <h1 className="hero-title">
                            Naujan Educational
                            <span className="red">Assistance Program</span>
                        </h1>

                        <p className="hero-desc">
                            Apply for educational assistance online. Submit your requirements,
                            track your application status, and receive real-time updates—all in one
                            secure, accessible platform.
                        </p>

                        <div className="hero-cta">
                            <Link href={route('register')} className="cta-start">
                                Start Your Application &nbsp;→
                            </Link>
                            <Link href={route('login')} className="cta-signin">
                                Sign In to Portal
                            </Link>
                        </div>

                        <div className="trust-row">
                            <span className="trust-item">
                                <svg fill="none" stroke="#1a2e5a" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z"/>
                                </svg>
                                Secure &amp; Encrypted
                            </span>
                            <span className="trust-item">
                                <svg fill="none" stroke="#1a2e5a" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"/>
                                </svg>
                                Paperless Submission
                            </span>
                            <span className="trust-item">
                                <svg fill="none" stroke="#1a2e5a" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/>
                                </svg>
                                Real-Time Updates
                            </span>
                            <span className="trust-item">
                                <svg fill="none" stroke="#1a2e5a" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 1.5H8.25A2.25 2.25 0 0 0 6 3.75v16.5a2.25 2.25 0 0 0 2.25 2.25h7.5A2.25 2.25 0 0 0 18 20.25V3.75a2.25 2.25 0 0 0-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3"/>
                                </svg>
                                Mobile-Friendly
                            </span>
                        </div>
                    </div>

                    {/* ── PHONE ── */}
                    <div className="hero-right">
                        <div className="phone-container">
                            <img
                                className="phone-img"
                                src="/images/floating_image.png"
                                alt="E-NEAP Mobile App"
                            />

                            {/* Status: Verified */}
                            <div className="fc fc-verified">
                                <span className="green-dot"/>
                                Status: <span className="green-text">Verified</span>
                            </div>

                            {/* Application Portal */}
                            <div className="fc fc-portal">
                                <div className="p-title">Application Portal</div>
                                <div className="p-sub">Academic Year 2026-2027</div>
                                <div className="p-sub">Deadline: Dec 31, 2026</div>
                                <span className="track-btn">Track Status</span>
                            </div>

                            {/* Status Updated notification */}
                            <div className="fc fc-notif">
                                <span style={{fontSize:16}}>🔔</span>
                                <div>
                                    <div className="n-title">Status Updated</div>
                                    <div className="n-sub">Your application has been received</div>
                                </div>
                            </div>

                            {/* Application Received */}
                            <div className="fc fc-received">
                                <span className="red-dot"/>
                                Application Received!
                            </div>
                        </div>
                    </div>

                </div>
            </section>
        </>
    );
}
