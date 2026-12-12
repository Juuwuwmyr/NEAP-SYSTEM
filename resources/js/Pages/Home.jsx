import React, { useState } from 'react';
import { Link } from '@inertiajs/react';
import { Head } from '@inertiajs/react';

export default function Home({ auth }) {
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [modalOpen, setModalOpen] = useState(false);
    const [modalTab, setModalTab] = useState('apply');
    const [toast, setToast] = useState({ show: false, msg: '' });
    const [faqOpen, setFaqOpen] = useState(0);
    const [activeStep, setActiveStep] = useState(0);

    function showToast(msg) {
        setToast({ show: true, msg });
        setTimeout(() => setToast({ show: false, msg: '' }), 3800);
    }

    function openModal(tab) {
        setModalTab(tab === 'staff' || tab === 'track' ? 'signin' : tab);
        setModalOpen(true);
        setMobileMenuOpen(false);
    }

    function handleSubmit(e) {
        e.preventDefault();
        setModalOpen(false);
        if (modalTab === 'apply')  showToast('Application started! Reference Code: NEAP-2026-08492');
        else if (modalTab === 'signin') showToast('Signed in to E-NEAP Portal.');
        else showToast('Ref #NEAP-2026-08492: Approved & Verified!');
    }

    const modalMeta = {
        apply:  { subtitle: 'AY 2026–2027 • Deadline: Dec 31, 2026', title: 'Start Your Application',   btn: 'Continue Application →', btnCls: 'bg-[#C92A2A] hover:bg-[#AD2121]' },
        signin: { subtitle: 'Official Online Portal',                  title: 'Sign In to Portal',        btn: 'Sign In →',              btnCls: 'bg-[#0E254B] hover:bg-[#103B70]' },
        track:  { subtitle: 'Real-Time Verification',                  title: 'Track Application Status', btn: 'Refresh Status',         btnCls: 'bg-[#0E254B] hover:bg-[#103B70]' },
    };

    const faqs = [
        { q: 'What are the required documents for E-NEAP?',         a: 'Applicants must upload their current Certificate of Registration (COR), latest Report Card, Barangay Certificate of Residency from Naujan, and a valid Student or Government ID.' },
        { q: 'When is the deadline for Academic Year 2026–2027?',   a: 'All online applications and requirement uploads must be submitted on or before December 31, 2026.' },
        { q: 'How do I check if my documents are verified?',        a: 'Sign in to the E-NEAP Portal or click Track Status using your reference code to see real-time verification checkmarks for each uploaded document.' },
    ];

    return (
        <>
            <Head title="E-NEAP | Naujan Educational Assistance Program" />

            <div className="bg-[#F4F6F9] text-slate-800 font-sans antialiased overflow-x-hidden" style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}>

                {/* ── NAVBAR ── */}
                <header className="sticky top-0 z-40 bg-white border-b border-slate-200/90">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="flex items-center justify-between h-[76px]">

                            {/* Logo */}
                            <a href="#" className="flex items-center gap-3 group">
                                <div className="w-10 h-10 rounded-[10px] flex items-center justify-center shrink-0 overflow-hidden">
                                    <img src="/images/logo.png" alt="E-NEAP Logo" className="w-10 h-10 object-contain" />
                                </div>
                                <div className="leading-tight">
                                    <div className="font-extrabold text-[19px] tracking-tight text-[#0E254B]">E-NEAP</div>
                                    <div className="text-[11px] font-medium text-slate-500">Naujan Educational Assistance Program</div>
                                </div>
                            </a>

                            {/* Desktop Nav */}
                            <nav className="hidden lg:flex items-center gap-8">
                                {['About','Features','How It Works','For Staff','FAQs'].map((label, i) => {
                                    const hrefs = ['#about','#features','#how-it-works','#for-staff','#faqs'];
                                    const isActive = label === 'Features';
                                    return (
                                        <a key={label} href={hrefs[i]}
                                            className={`relative py-2 text-[14px] transition-colors ${isActive ? 'font-semibold text-[#0E254B]' : 'font-medium text-slate-600 hover:text-[#0E254B]'}`}>
                                            {label}
                                            {isActive && <span className="absolute left-0 right-0 -bottom-0.5 h-[2.5px] bg-[#C92A2A] rounded-full" />}
                                        </a>
                                    );
                                })}
                            </nav>

                            {/* Auth Buttons */}
                            <div className="hidden sm:flex items-center gap-3">
                                {auth?.user ? (
                                    <Link href={route('dashboard')} className="px-4 py-2 rounded-lg text-[13.5px] font-semibold text-white bg-[#0E254B] hover:bg-[#103B70] transition-all">
                                        Dashboard
                                    </Link>
                                ) : (
                                    <>
                                        <button onClick={() => openModal('signin')} className="px-4 py-2 rounded-lg text-[13.5px] font-semibold text-[#0E254B] bg-white border border-slate-300 hover:border-[#0E254B] hover:bg-slate-50 transition-all cursor-pointer">
                                            Sign In
                                        </button>
                                        <button onClick={() => openModal('apply')} className="px-4 py-2 rounded-lg text-[13.5px] font-semibold text-white bg-[#C92A2A] hover:bg-[#AD2121] transition-all cursor-pointer">
                                            Apply Now
                                        </button>
                                    </>
                                )}
                            </div>

                            {/* Mobile Hamburger */}
                            <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="lg:hidden p-2 rounded-lg text-[#0E254B] hover:bg-slate-100">
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                                </svg>
                            </button>
                        </div>
                    </div>

                    {/* Mobile Menu */}
                    {mobileMenuOpen && (
                        <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-2 shadow-lg">
                            <a href="#about"         className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">About</a>
                            <a href="#features"      className="block px-3 py-2 rounded-lg text-sm font-bold text-[#C92A2A] bg-red-50">Features</a>
                            <a href="#how-it-works"  className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">How It Works</a>
                            <a href="#for-staff"     className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">For Staff</a>
                            <a href="#faqs"          className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100">FAQs</a>
                            <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2.5">
                                <button onClick={() => openModal('signin')} className="py-2 rounded-lg text-sm font-semibold text-[#0E254B] border border-slate-300 cursor-pointer">Sign In</button>
                                <button onClick={() => openModal('apply')}  className="py-2 rounded-lg text-sm font-semibold text-white bg-[#C92A2A] cursor-pointer">Apply Now</button>
                            </div>
                        </div>
                    )}
                </header>

                {/* ── HERO ── */}
                <section className="relative bg-[#F4F6F9] min-h-[380px] lg:min-h-[420px] flex items-center border-b border-slate-200">

                    {/* SVG Geometric Backdrop */}
                    <svg className="hidden lg:block pointer-events-none absolute inset-0 w-full h-full z-0" viewBox="0 0 1440 660" preserveAspectRatio="none" aria-hidden="true">
                        <rect width="1440" height="600" fill="#F4F6F9" />
                        <polygon points="0,245 315,0 640,0 140,660 0,660" fill="#ECEFF4" opacity="0.7" />
                        <polygon points="560,0 715,0 915,660 740,660" fill="#E3E8F0" />
                        <polygon points="0,0 315,0 0,245" fill="#DCE2EC" />
                        <polygon points="0,0 295,0 0,228" fill="#C92A2A" />
                        <polygon points="695,0 755,0 965,660 895,660" fill="#C92A2A" />
                    </svg>

                    {/* Mobile red wedge */}
                    <div className="lg:hidden pointer-events-none absolute top-0 left-0 w-52 h-36 bg-[#C92A2A] z-0" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />

                    {/* Right navy panel + graduation photo */}
                    <div className="hidden lg:block absolute inset-y-0 right-0 w-[49%] bg-[#0D2B52] z-0 overflow-hidden" style={{ clipPath: 'polygon(2% 0, 100% 0, 100% 100%, 31% 100%)' }}>
                        <img
                            src="/images/graduation.jpeg"
                            alt="Graduating students tossing caps"
                            className="w-full h-full object-cover object-center"
                            style={{ opacity: 1 }}
                        />
                        {/* Low-opacity navy overlay */}
                        <div className="absolute inset-0" style={{ background: 'rgba(13,43,82,0.72)' }} />
                    </div>

                    {/* Bottom sweep SVG */}
                    <svg className="hidden lg:block pointer-events-none absolute bottom-0 right-0 w-[64%] h-[165px] z-10" viewBox="0 0 920 165" preserveAspectRatio="none" aria-hidden="true">
                        <path d="M 130,35 Q 480,75 920,108 L 920,165 L 220,165 Z" fill="#C92A2A" />
                        <path d="M 165,78 Q 500,108 920,132 L 920,165 L 240,165 Z" fill="#F3D4D6" />
                        <path d="M 205,118 Q 530,138 920,152 L 920,165 L 260,165 Z" fill="#FFFFFF" />
                    </svg>

                    {/* Hero Content */}
                    <div className="relative z-20 max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12 py-12 lg:py-16 w-full">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-6 items-center">

                            {/* Left */}
                            <div className="lg:col-span-6 space-y-6 text-left pt-4 lg:pt-0">
                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#C92A2A] text-white text-[12px] font-semibold tracking-wide">
                                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                    Official Online Application Portal
                                </div>

                                <h1 className="font-extrabold text-[38px] sm:text-[48px] xl:text-[52px] tracking-tight leading-[1.12]">
                                    <span className="block text-[#0E254B]">Naujan Educational</span>
                                    <span className="block text-[#C92A2A] mt-0.5">Assistance Program</span>
                                </h1>

                                <p className="text-[#334155] text-[15px] sm:text-[16.5px] leading-[1.6] max-w-[510px]">
                                    Apply for educational assistance online. Submit your requirements, track your application status, and receive real-time updates—all in one secure, accessible platform.
                                </p>

                                <div className="flex flex-wrap items-center gap-3.5 pt-1">
                                    <button onClick={() => openModal('apply')} className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg text-[14.5px] font-semibold text-white bg-[#C92A2A] hover:bg-[#AD2121] shadow-md transition-all cursor-pointer">
                                        Start Your Application <span className="text-base leading-none">→</span>
                                    </button>
                                    <button onClick={() => openModal('signin')} className="inline-flex items-center justify-center px-6 py-3.5 rounded-lg text-[14.5px] font-semibold text-[#0E254B] bg-white/90 hover:bg-white border border-slate-300 hover:border-[#0E254B] transition-all cursor-pointer">
                                        Sign In to Portal
                                    </button>
                                </div>

                                <div className="pt-3 flex flex-wrap items-center gap-x-5 gap-y-2.5 text-[12px] font-medium text-slate-600">
                                    <div className="flex items-center gap-1.5">
                                        <svg className="w-4 h-4 text-[#0E254B] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" /></svg>
                                        Secure &amp; Encrypted
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <svg className="w-4 h-4 text-[#0E254B] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" /></svg>
                                        Paperless Submission
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <svg className="w-4 h-4 text-[#0E254B] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>
                                        Real-Time Updates
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <svg className="w-4 h-4 text-[#0E254B] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 1.5H8.25A2.25 2.25 0 0 0 6 3.75v16.5a2.25 2.25 0 0 0 2.25 2.25h7.5A2.25 2.25 0 0 0 18 20.25V3.75a2.25 2.25 0 0 0-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3" /></svg>
                                        Mobile-Friendly
                                    </div>
                                </div>
                            </div>

                            {/* Right — Floating Phone Design */}
                            <div className="lg:col-span-6 relative flex items-center justify-center lg:justify-center py-8">

                                {/* Mobile backdrop */}
                                <div className="lg:hidden absolute inset-0 rounded-3xl bg-gradient-to-br from-[#0D2B52] via-[#143D73] to-[#C92A2A] overflow-hidden shadow-xl">
                                    <img src="/images/graduation.webp" alt="Graduation" className="w-full h-full object-cover opacity-30" />
                                </div>

                                {/* Phone + floating cards wrapper */}
                                <div className="relative select-none" style={{ width: '300px', marginTop: '40px' }}>

                                    {/* ── PHONE MOCKUP ── */}
                                    <div className="phone-3d-assembly relative z-20">
                                        {/* Outer metallic shell */}
                                        <div style={{
                                            borderRadius: '44px',
                                            background: 'linear-gradient(145deg, #cbd5e1 0%, #64748b 35%, #334155 75%, #94a3b8 100%)',
                                            padding: '5px 5px 20px',
                                            boxShadow: '4px 5px 0 #6d819c, 7px 9px 0 #4a5d78, 9px 11px 1px #2d3c52, -12px 26px 46px -8px rgba(9,26,54,0.45), 0 12px 24px -6px rgba(9,26,54,0.28)',
                                            position: 'relative',
                                        }}>
                                            {/* Power button */}
                                            <div style={{ position:'absolute', right:'-7px', top:'100px', width:'3px', height:'48px', background:'#94a3b8', borderRadius:'0 2px 2px 0' }} />
                                            {/* Volume buttons */}
                                            <div style={{ position:'absolute', left:'-7px', top:'80px',  width:'3px', height:'32px', background:'#94a3b8', borderRadius:'2px 0 0 2px' }} />
                                            <div style={{ position:'absolute', left:'-7px', top:'122px', width:'3px', height:'32px', background:'#94a3b8', borderRadius:'2px 0 0 2px' }} />

                                            {/* Black bezel */}
                                            <div style={{ borderRadius:'40px', background:'#0a0e17', padding:'6px', boxShadow:'inset 0 0 0 1px rgba(255,255,255,0.12)' }}>
                                                {/* Screen */}
                                                <div style={{ borderRadius:'34px', overflow:'hidden', background:'#f8fafc' }}>

                                                    {/* Dynamic island */}
                                                    <div style={{ position:'relative', zIndex:10, background:'#C92A2A', paddingTop:'14px' }}>
                                                        <div style={{ position:'absolute', top:'8px', left:'50%', transform:'translateX(-50%)', width:'88px', height:'18px', background:'#0a0e17', borderRadius:'12px' }} />
                                                    </div>

                                                    {/* Status bar */}
                                                    <div style={{ background:'#C92A2A', color:'white', display:'flex', justifyContent:'space-between', alignItems:'center', padding:'5px 18px 8px', fontSize:'11px', fontWeight:700 }}>
                                                        <span>9:41</span>
                                                        <div style={{ display:'flex', alignItems:'center', gap:'5px' }}>
                                                            <svg width="13" height="13" viewBox="0 0 24 16" fill="white"><rect x="0" y="8" width="4" height="8" rx="1"/><rect x="6" y="4" width="4" height="12" rx="1"/><rect x="12" y="0" width="4" height="16" rx="1"/><rect x="18" y="2" width="4" height="14" rx="1"/></svg>
                                                            <div style={{ width:'18px', height:'9px', border:'1.5px solid rgba(255,255,255,0.8)', borderRadius:'3px', padding:'1.5px' }}>
                                                                <div style={{ width:'100%', height:'100%', background:'white', borderRadius:'1px' }} />
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* App header */}
                                                    <div style={{ background:'#C92A2A', color:'white', display:'flex', alignItems:'center', justifyContent:'space-between', padding:'2px 16px 12px' }}>
                                                        <div style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                                                            <div style={{ width:'24px', height:'24px', background:'#103263', borderRadius:'6px', display:'flex', alignItems:'center', justifyContent:'center', overflow:'hidden' }}>
                                                                <img src="/images/logo.png" alt="E-NEAP" style={{ width:'18px', height:'18px', objectFit:'contain' }} />
                                                            </div>
                                                            <span style={{ fontSize:'14px', fontWeight:700 }}>E-NEAP Mobile</span>
                                                        </div>
                                                        <svg width="17" height="17" fill="none" stroke="white" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"/></svg>
                                                    </div>

                                                    {/* Screen body */}
                                                    <div style={{ background:'#f1f5f9', padding:'10px', display:'flex', flexDirection:'column', gap:'8px', minHeight:'440px' }}>

                                                        {/* Status card */}
                                                        <div style={{ background:'white', borderRadius:'12px', padding:'11px 13px', boxShadow:'0 1px 4px rgba(0,0,0,0.08)', border:'1px solid #e2e8f0' }}>
                                                            <div style={{ fontSize:'11.5px', fontWeight:700, color:'#0E254B', marginBottom:'7px' }}>Application Status:</div>
                                                            <div style={{ display:'inline-flex', alignItems:'center', gap:'5px', background:'#ecfdf5', border:'1px solid #a7f3d0', borderRadius:'20px', padding:'3px 10px', fontSize:'11px', fontWeight:700, color:'#065f46' }}>
                                                                <span style={{ width:'14px', height:'14px', background:'#059669', borderRadius:'50%', color:'white', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'9px' }}>✓</span>
                                                                Approved
                                                            </div>
                                                        </div>

                                                        {/* Requirements card */}
                                                        <div style={{ background:'white', borderRadius:'12px', padding:'11px 13px', boxShadow:'0 1px 4px rgba(0,0,0,0.08)', border:'1px solid #e2e8f0' }}>
                                                            <div style={{ fontSize:'11.5px', fontWeight:700, color:'#0E254B', marginBottom:'8px' }}>Submitted Requirements</div>
                                                            <div style={{ display:'flex', flexDirection:'column', gap:'6px', paddingLeft:'16px', position:'relative' }}>
                                                                <div style={{ position:'absolute', left:'5px', top:'2px', bottom:'2px', width:'1.5px', background:'#a7f3d0' }} />
                                                                {['Certificate of Registration','Report Card','Barangay Certificate'].map(doc => (
                                                                    <div key={doc} style={{ display:'flex', alignItems:'center', gap:'5px', position:'relative' }}>
                                                                        <span style={{ position:'absolute', left:'-16px', width:'13px', height:'13px', background:'#059669', borderRadius:'50%', color:'white', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'8px', fontWeight:700 }}>✓</span>
                                                                        <span style={{ fontSize:'10.5px', color:'#374151', fontWeight:500 }}>{doc}</span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                            <div style={{ marginTop:'10px', background:'#0E3A6E', color:'white', borderRadius:'8px', padding:'6px 0', fontSize:'11px', fontWeight:700, textAlign:'center', cursor:'pointer' }}>
                                                                Track Status
                                                            </div>
                                                        </div>

                                                        {/* Notification */}
                                                        <div style={{ background:'white', borderRadius:'12px', padding:'10px 13px', boxShadow:'0 1px 4px rgba(0,0,0,0.08)', border:'1px solid #e2e8f0', display:'flex', gap:'8px', alignItems:'flex-start' }}>
                                                            <div style={{ width:'26px', height:'26px', background:'#fef3c7', borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                                                                <svg width="14" height="14" fill="#f59e0b" viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7v4.29l-1.71 1.7A1 1 0 0 0 4 16.7h16a1 1 0 0 0 .71-1.71L19 13.29V9a7 7 0 0 0-7-7zm0 20a3 3 0 0 0 2.83-2H9.17A3 3 0 0 0 12 22z"/></svg>
                                                            </div>
                                                            <div style={{ flex:1 }}>
                                                                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'3px' }}>
                                                                    <span style={{ fontSize:'11px', fontWeight:700, color:'#0E254B' }}>Status Updated</span>
                                                                    <span style={{ fontSize:'9px', color:'#94a3b8' }}>1m ago</span>
                                                                </div>
                                                                <span style={{ fontSize:'9.5px', color:'#64748b' }}>Your application has been received.</span>
                                                            </div>
                                                        </div>

                                                        {/* Home indicator */}
                                                        <div style={{ display:'flex', justifyContent:'center', paddingTop:'4px', paddingBottom:'6px' }}>
                                                            <div style={{ width:'80px', height:'5px', background:'rgba(15,23,42,0.75)', borderRadius:'4px' }} />
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* ── FLOATING CARDS ── */}
                                    {/* Status: Verified */}
                                    <div className="float-a ref-float-card absolute z-30 top-[100px] -right-[110px] px-3 py-2 rounded-xl flex items-center gap-2">
                                        <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                                            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5"/></svg>
                                        </span>
                                        <span className="text-[12px] font-bold text-[#0E254B] whitespace-nowrap">
                                            Status: <span className="text-emerald-600">Verified</span>
                                        </span>
                                    </div>

                                    {/* Application Portal */}
                                    <div className="float-b ref-float-card absolute z-30 bottom-[120px] -left-[140px] px-3.5 py-3 rounded-xl w-[160px]">
                                        <div className="font-bold text-[12px] text-[#0E254B]">Application Portal</div>
                                        <div className="text-[10px] font-medium text-slate-500 mt-1">Academic Year 2026–2027</div>
                                        <div className="text-[10px] font-semibold text-slate-700 mt-0.5">Deadline: Dec 31, 2026</div>
                                    </div>

                                    {/* Application Received */}
                                    <div className="float-a ref-float-card absolute z-30 bottom-[50px] -right-[120px] px-3 py-2 rounded-xl flex items-center gap-2">
                                        <span className="w-5 h-5 rounded-full bg-[#C92A2A] text-white flex items-center justify-center font-extrabold text-[11px] shrink-0">!</span>
                                        <span className="text-[12px] font-bold text-[#0E254B] whitespace-nowrap">Application Received!</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── STATS BAR ── */}
                <div className="relative z-30 -mt-10 px-4 sm:px-8 lg:px-16">
                    <div className="max-w-[1100px] mx-auto bg-white rounded-2xl shadow-xl border border-slate-200/80">
                        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-slate-100">
                            {[
                                {
                                    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.172-.879-1.172-2.303 0-3.182.878-.659 2.242-.659 3.252 0l.344.258M12 2.25v1.5m0 15.75v1.5" /></svg>,
                                    iconBg: 'bg-slate-100 text-slate-500',
                                    value: '₱25M+',
                                    label: 'Disbursed Assistance',
                                },
                                {
                                    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M4.26 10.147a60.438 60.438 0 0 0-.491 6.347A48.627 48.627 0 0 1 12 20.904a48.627 48.627 0 0 1 8.232-4.41 60.46 60.46 0 0 0-.491-6.347m-15.482 0a50.57 50.57 0 0 0-2.658-.813A59.906 59.906 0 0 1 12 3.493a59.903 59.903 0 0 1 10.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0 1 12 13.489a50.702 50.702 0 0 1 7.74-3.342M6.75 15a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm0 0v-3.675A55.378 55.378 0 0 1 12 8.443m-7.007 11.55A5.981 5.981 0 0 0 6.75 15.75v-1.5" /></svg>,
                                    iconBg: 'bg-red-50 text-[#C92A2A]',
                                    value: '4,850+',
                                    label: 'Naujan Scholars Supported',
                                },
                                {
                                    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" /></svg>,
                                    iconBg: 'bg-emerald-50 text-emerald-600',
                                    value: '100%',
                                    label: 'Paperless Review',
                                },
                                {
                                    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" /></svg>,
                                    iconBg: 'bg-red-50 text-[#C92A2A]',
                                    value: '48-Hr',
                                    label: 'Average Verification',
                                },
                            ].map((s, i) => (
                                <div key={i} className="flex items-center gap-4 px-6 py-5">
                                    <div className={`w-10 h-10 rounded-xl ${s.iconBg} flex items-center justify-center shrink-0`}>
                                        {s.icon}
                                    </div>
                                    <div>
                                        <div className="font-extrabold text-[22px] text-[#0E254B] leading-tight">{s.value}</div>
                                        <div className="text-[11.5px] text-slate-500 font-medium mt-0.5">{s.label}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* ── ABOUT ── */}
                <section id="about" className="bg-[#F4F6F9] py-20 border-b border-slate-200">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">

                            {/* LEFT */}
                            <div className="space-y-6">
                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#C92A2A] text-white text-[11px] font-bold uppercase tracking-widest">
                                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                    About the Program • AY 2026–2027
                                </div>

                                <div className="flex flex-col lg:flex-row lg:items-start lg:gap-6">
                                    <h2 className="font-extrabold text-[32px] sm:text-[38px] leading-[1.15] text-[#0E254B] tracking-tight lg:w-[55%] shrink-0">
                                        Empowering Every Naujeño Student Through Transparent Digital Aid
                                    </h2>
                                    <p className="text-slate-600 text-[14.5px] leading-relaxed mt-4 lg:mt-1">
                                        An official initiative of the Municipal Government of Naujan ensuring equitable, fast, and merit-based financial support across all 70 barangays.
                                    </p>
                                </div>

                                {/* White card */}
                                <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
                                    <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 rounded-lg bg-[#C92A2A] flex items-center justify-center shrink-0 overflow-hidden">
                                            <img src="/images/logo.png" alt="E-NEAP" className="w-5 h-5 object-contain" />
                                        </div>
                                        <span className="text-[11px] font-bold uppercase tracking-widest text-[#C92A2A]">Municipal Educational Commitment</span>
                                    </div>
                                    <h3 className="font-extrabold text-[20px] text-[#0E254B] leading-snug">
                                        Zero Long Queues. Direct-to-Student Financial Grants.
                                    </h3>
                                    <p className="text-slate-600 text-[14px] leading-relaxed">
                                        E-NEAP eliminates manual paper bottlenecks by connecting students, barangay officials, and municipal evaluators in one unified civic portal. Track every verification milestone from your phone or computer.
                                    </p>
                                    <div className="pt-1">
                                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Eligible Academic Tracks</span>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2">
                                            {[
                                                { title: 'Senior High', sub: 'Grades 11–12', desc: 'Public & accredited private SHS scholars residing in Naujan.' },
                                                { title: 'College / Univ', sub: 'Undergraduate', desc: 'State universities, local colleges, and recognized HEIs.' },
                                                { title: 'Tech-Voc', sub: 'TESDA / Diploma', desc: 'Accredited technical-vocational and skills certification tracks.' },
                                            ].map(track => (
                                                <div key={track.title} className="rounded-xl bg-[#F4F6F9] border border-slate-200 p-3">
                                                    <div className="font-bold text-[13px] text-[#0E254B]">{track.title}</div>
                                                    <div className="text-[11px] font-semibold text-[#C92A2A] mb-1">{track.sub}</div>
                                                    <p className="text-[11px] text-slate-500 leading-snug">{track.desc}</p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* RIGHT */}
                            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
                                <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Readiness Check</span>
                                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200">3 / 4 Ready</span>
                                </div>
                                <h3 className="font-extrabold text-[20px] text-[#0E254B]">Required Documents</h3>
                                <div className="space-y-3">
                                    {[
                                        { checked: true,  label: 'Certificate of Registration (COR)', detail: 'Official stamped enrollment form for AY 2026-2027', fmt: 'PDF/JPG' },
                                        { checked: true,  label: 'Certified Report Card / Grades',    detail: 'Latest semester Form 138 or official scholastic record', fmt: 'PDF/JPG' },
                                        { checked: true,  label: 'Barangay Certificate of Residency', detail: 'Issued within 6 months by your Naujan Barangay Hall', fmt: 'PDF/JPG' },
                                        { checked: false, label: 'Valid School or Government ID',     detail: 'Front and back clear scan with visible signature', fmt: 'PDF/JPG' },
                                    ].map((doc, i) => (
                                        <div key={i} className={`flex items-start gap-3 p-3 rounded-xl border ${doc.checked ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
                                            <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${doc.checked ? 'bg-emerald-500' : 'border-2 border-slate-300'}`}>
                                                {doc.checked && (
                                                    <svg className="w-3 h-3" fill="none" stroke="white" strokeWidth="3" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5"/></svg>
                                                )}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className={`font-semibold text-[13px] ${doc.checked ? 'text-[#0E254B]' : 'text-slate-500'}`}>{doc.label}</div>
                                                <div className="text-[11px] text-slate-400 mt-0.5">{doc.detail}</div>
                                            </div>
                                            <span className="text-[10px] font-bold text-slate-400 shrink-0 mt-0.5">{doc.fmt}</span>
                                        </div>
                                    ))}
                                </div>
                                <button onClick={() => openModal('apply')} className="w-full py-3 rounded-xl bg-[#0E254B] text-white font-bold text-[14px] hover:bg-[#103B70] transition-all cursor-pointer">
                                    Upload Your Documents Online →
                                </button>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── PROGRAM CALENDAR ── */}
                <section className="py-10 px-4 sm:px-8 lg:px-12 bg-[#F4F6F9]">
                    <div className="max-w-[1360px] mx-auto">
                        <div className="bg-[#0E254B] rounded-3xl px-8 py-10">
                            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
                                <div className="space-y-2">
                                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#C92A2A] text-white text-[11px] font-bold uppercase tracking-widest">
                                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                        Cycle Active
                                    </div>
                                    <h2 className="font-extrabold text-[28px] sm:text-[32px] text-white leading-tight">
                                        AY 2026–2027 Program Calendar
                                    </h2>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 lg:w-[62%]">
                                    {[
                                        { phase: 'Phase 01', status: 'Open Now',  title: 'Online Filing & Upload',          date: 'Until December 31, 2026' },
                                        { phase: 'Phase 02', status: 'Rolling',   title: 'Digital Verification',             date: 'Within 48 Hours of Submission' },
                                        { phase: 'Phase 03', status: 'Scheduled', title: 'QR Voucher & Payout',              date: 'Batch Release via SMS & Portal' },
                                    ].map(ph => (
                                        <div key={ph.phase} className="bg-[#163a6e] rounded-2xl p-5 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{ph.phase}</span>
                                                <span className="text-[10px] font-bold text-[#C92A2A] uppercase">{ph.status}</span>
                                            </div>
                                            <div className="font-bold text-[14px] text-white">{ph.title}</div>
                                            <div className="text-[12px] text-slate-300">{ph.date}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── FEATURES ── */}
                <section id="features" className="py-20 bg-white border-b border-slate-200">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="text-center max-w-2xl mx-auto mb-14">
                            <span className="inline-block px-3.5 py-1 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-3">Platform Capabilities</span>
                            <h2 className="font-extrabold text-[32px] sm:text-[38px] text-[#0E254B] tracking-tight leading-tight">
                                Built for Speed, Security &amp; Civic Transparency
                            </h2>
                            <p className="text-slate-500 mt-3 text-[15px]">
                                Every tool on E-NEAP is purpose-built for Naujan's students, barangay officials, and municipal evaluators.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                            {[
                                {
                                    color: 'bg-[#0E254B]',
                                    title: 'Instant Document Upload',
                                    desc: 'Snap photos or attach PDFs of your COR, grades, and barangay clearance with automatic file compression and clarity checks.',
                                    extra: (
                                        <div className="mt-3 bg-[#F4F6F9] rounded-lg p-2.5">
                                            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                                                <span className="font-mono">COR_AY2026_2027.pdf</span>
                                                <span className="font-bold text-emerald-600">100%</span>
                                            </div>
                                            <div className="w-full h-1.5 bg-slate-200 rounded-full"><div className="w-full h-full bg-emerald-500 rounded-full" /></div>
                                        </div>
                                    ),
                                    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />,
                                },
                                {
                                    color: 'bg-[#C92A2A]',
                                    title: 'Real-Time SMS & Portal Alerts',
                                    desc: 'Receive instant push notifications and SMS updates the moment your documents are reviewed or approved for release.',
                                    extra: (
                                        <div className="mt-3 flex items-center gap-2 bg-[#F4F6F9] rounded-lg p-2.5">
                                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                            <span className="text-[11px] font-semibold text-slate-600">E-NEAP Alert: Requirements verified!</span>
                                        </div>
                                    ),
                                    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />,
                                },
                                {
                                    color: 'bg-[#0E254B]',
                                    title: 'Smart QR Digital Voucher',
                                    desc: 'Once approved, generate an encrypted QR claim pass for rapid identity verification during municipal payout distribution.',
                                    extra: (
                                        <div className="mt-3 bg-[#F4F6F9] rounded-lg p-2.5 text-center">
                                            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Digital Claim Pass</div>
                                            <div className="text-[11px] font-mono font-bold text-[#0E254B] mt-0.5">NEAP-2026-8841</div>
                                            <div className="text-[10px] text-emerald-600 font-bold">QR READY</div>
                                        </div>
                                    ),
                                    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 3.75 9.375v-4.5ZM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 0 1-1.125-1.125v-4.5ZM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 13.5 9.375v-4.5Z" />,
                                },
                                {
                                    color: 'bg-[#C92A2A]',
                                    title: 'Bank-Grade Encryption',
                                    desc: 'All student records, academic transcripts, and personal IDs are safeguarded with TLS 1.3 and strict Data Privacy Act controls.',
                                    extra: null,
                                    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />,
                                },
                                {
                                    color: 'bg-[#0E254B]',
                                    title: 'Zero-Queue Scheduling',
                                    desc: 'Assigned barangay payout windows eliminate overcrowding at the Municipal Hall so scholars claim grants in minutes.',
                                    extra: null,
                                    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />,
                                },
                                {
                                    color: 'bg-[#C92A2A]',
                                    title: 'Scholarship Tier Matching',
                                    desc: 'Automatically routes your profile to the right municipal assistance category based on year level, GWA, and household criteria.',
                                    extra: null,
                                    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 12c0-1.232-.046-2.453-.138-3.662a4.006 4.006 0 0 0-3.7-3.7 48.678 48.678 0 0 0-7.324 0 4.006 4.006 0 0 0-3.7 3.7c-.017.22-.032.441-.046.662M19.5 12l3-3m-3 3-3-3m-12 3c0 1.232.046 2.453.138 3.662a4.006 4.006 0 0 0 3.7 3.7 48.656 48.656 0 0 0 7.324 0 4.006 4.006 0 0 0 3.7-3.7c.017-.22.032-.441.046-.662M4.5 12l3 3m-3-3-3 3" />,
                                },
                            ].map(f => (
                                <div key={f.title} className="bg-white rounded-2xl p-6 border border-slate-200 hover:shadow-lg transition-all">
                                    <div className={`w-11 h-11 rounded-xl ${f.color} text-white flex items-center justify-center mb-4`}>
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">{f.icon}</svg>
                                    </div>
                                    <h3 className="font-bold text-[16px] text-[#0E254B] mb-2">{f.title}</h3>
                                    <p className="text-[13.5px] text-slate-500 leading-relaxed">{f.desc}</p>
                                    {f.extra}
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* ── HOW IT WORKS ── */}
                <section id="how-it-works" className="py-20 bg-[#F4F6F9] border-b border-slate-200">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">

                            {/* LEFT */}
                            <div className="space-y-6">
                                <div>
                                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-4">
                                        Interactive Process Guide
                                    </div>
                                    <div className="flex flex-col lg:flex-row lg:items-start lg:gap-5">
                                        <h2 className="font-extrabold text-[30px] sm:text-[36px] text-[#0E254B] leading-tight tracking-tight lg:w-1/2 shrink-0">
                                            How It Works in 4 Simple Steps
                                        </h2>
                                        <p className="text-slate-500 text-[14px] leading-relaxed mt-3 lg:mt-1">
                                            Click any step on the left to preview how your live application dashboard updates in real time.
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    {[
                                        { n: '01', title: 'Create Student Account',       desc: 'Register with your Naujan barangay details, school information, and active mobile number.' },
                                        { n: '02', title: 'Upload Required Documents',    desc: 'Submit clear scans of your Certificate of Registration, Report Card, and Barangay Certificate.' },
                                        { n: '03', title: 'Online Evaluator Verification',desc: 'Municipal evaluators validate your uploaded documents within 48 hours and send instant alerts.' },
                                        { n: '04', title: 'Receive Educational Assistance',desc: 'Download your QR Digital Voucher and claim your grant during your scheduled barangay release.' },
                                    ].map((step, i) => (
                                        <button
                                            key={i}
                                            onClick={() => setActiveStep(i)}
                                            className={`w-full text-left flex items-start gap-4 p-4 rounded-2xl border transition-all cursor-pointer ${
                                                activeStep === i
                                                    ? 'bg-white border-[#0E254B] shadow-md'
                                                    : 'bg-white/60 border-slate-200 hover:border-slate-300 hover:bg-white'
                                            }`}
                                        >
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-extrabold text-[13px] shrink-0 mt-0.5 ${
                                                activeStep === i ? 'bg-[#0E254B] text-white' : 'bg-slate-100 text-slate-500'
                                            }`}>
                                                {step.n}
                                            </div>
                                            <div className="flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span className={`font-bold text-[14px] ${ activeStep === i ? 'text-[#0E254B]' : 'text-slate-700'}`}>{step.title}</span>
                                                    {activeStep === i && (
                                                        <span className="px-2 py-0.5 rounded-full bg-[#C92A2A] text-white text-[10px] font-bold">Active Preview</span>
                                                    )}
                                                </div>
                                                <p className="text-[12.5px] text-slate-500 mt-0.5 leading-snug">{step.desc}</p>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* RIGHT — Simulator */}
                            <div className="bg-[#0E254B] rounded-3xl p-6 text-white space-y-5">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Live Student Portal Simulator</div>
                                        <div className="text-[12px] font-bold text-slate-300 mt-0.5">
                                            STEP {String(activeStep + 1).padStart(2,'0')} / 04
                                        </div>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold">
                                        {['Profile Created','Docs Uploaded','Under Review','Voucher Ready'][activeStep]}
                                    </span>
                                </div>

                                <div className="bg-[#163a6e] rounded-2xl p-4 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">Applicant Reference</span>
                                        <span className="font-mono text-[12px] font-bold text-white">NEAP-2026-8841</span>
                                    </div>

                                    {/* Progress bar */}
                                    <div>
                                        <div className="flex justify-between text-[11px] text-slate-400 mb-1.5">
                                            <span>Application Progress</span>
                                            <span className="font-bold text-white">{[25, 50, 75, 100][activeStep]}%</span>
                                        </div>
                                        <div className="w-full h-2 bg-[#0E254B] rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-[#C92A2A] rounded-full transition-all duration-500"
                                                style={{ width: `${[25,50,75,100][activeStep]}%` }}
                                            />
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between pt-1">
                                        <span className="text-[12px] text-slate-300">
                                            {['Student Profile & Eligibility','Document Submission','Evaluator Verification','Grant Disbursement'][activeStep]}
                                        </span>
                                        <span className="text-[11px] font-bold text-emerald-400">✓ {activeStep === 0 ? 'Completed' : activeStep === 1 ? 'Uploaded' : activeStep === 2 ? 'In Review' : 'Released'}</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-400 pt-1">
                                        <span>Barangay: Poblacion II, Naujan</span>
                                        <span>Track: College Assistance</span>
                                    </div>
                                </div>

                                <div className="flex gap-3">
                                    <button
                                        onClick={() => setActiveStep(s => Math.min(s + 1, 3))}
                                        className="flex-1 py-2.5 rounded-xl border border-white/30 text-white text-[13px] font-bold hover:bg-white/10 transition-all cursor-pointer"
                                    >
                                        Simulate Next Step →
                                    </button>
                                    <button
                                        onClick={() => openModal('apply')}
                                        className="flex-1 py-2.5 rounded-xl bg-[#C92A2A] text-white text-[13px] font-bold hover:bg-[#AD2121] transition-all cursor-pointer"
                                    >
                                        Start Real Application
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── FAQ ── */}
                <section id="faqs" className="py-20 bg-white border-b border-slate-200">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="grid grid-cols-1 lg:grid-cols-5 gap-12">

                            {/* LEFT */}
                            <div className="lg:col-span-2 space-y-5">
                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold uppercase tracking-widest">
                                    Help &amp; Guidelines
                                </div>
                                <h2 className="font-extrabold text-[32px] sm:text-[38px] text-[#0E254B] tracking-tight leading-tight">
                                    Frequently Asked Questions
                                </h2>
                                <p className="text-slate-500 text-[15px] leading-relaxed">
                                    Everything you need to know about Academic Year 2026–2027 eligibility, document uploads, and grant disbursement.
                                </p>
                                <div className="flex flex-wrap gap-2 pt-2">
                                    {['All Questions','General','Requirements','Payout & Release'].map((pill, i) => (
                                        <span key={pill} className={`px-3 py-1.5 rounded-full text-[12px] font-bold border cursor-default ${
                                            i === 0 ? 'bg-[#0E254B] text-white border-[#0E254B]' : 'bg-white text-slate-500 border-slate-200 hover:border-slate-400'
                                        }`}>{pill}</span>
                                    ))}
                                </div>
                            </div>

                            {/* RIGHT */}
                            <div className="lg:col-span-3 space-y-3">
                                {[
                                    {
                                        q: 'Who is eligible to apply for the Naujan Educational Assistance Program (E-NEAP)?',
                                        a: 'Bona fide residents of any of the 70 barangays of Naujan currently enrolled in Senior High School, College/University, or accredited TESDA Technical-Vocational programs for Academic Year 2026-2027 are eligible to apply.',
                                    },
                                    {
                                        q: 'What documents must be uploaded to the E-NEAP portal?',
                                        a: 'Certificate of Registration (COR), Certified Report Card, Barangay Certificate of Residency from Naujan, and a valid School or Government ID.',
                                    },
                                    {
                                        q: 'When is the final deadline for AY 2026–2027 applications?',
                                        a: 'December 31, 2026. Late submissions will not be accepted.',
                                    },
                                    {
                                        q: 'How will I receive my financial assistance once approved?',
                                        a: 'Via QR Digital Voucher redeemable at the Municipal Hall during your assigned barangay payout schedule.',
                                    },
                                ].map((f, i) => (
                                    <div key={i} className="bg-[#F4F6F9] rounded-2xl border border-slate-200">
                                        <button
                                            onClick={() => setFaqOpen(faqOpen === i ? null : i)}
                                            className="w-full flex items-center justify-between gap-4 p-5 cursor-pointer text-left"
                                        >
                                            <span className={`font-bold text-[14px] ${faqOpen === i ? 'text-[#0E254B]' : 'text-slate-700'}`}>{f.q}</span>
                                            <span className={`text-[#C92A2A] font-bold text-xl transition-transform shrink-0 ${faqOpen === i ? 'rotate-45' : ''}`}>+</span>
                                        </button>
                                        {faqOpen === i && (
                                            <div className="px-5 pb-5">
                                                <p className="text-[13.5px] text-slate-600 leading-relaxed">{f.a}</p>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── CTA BANNER ── */}
                <section className="py-10 px-4 sm:px-8 lg:px-12 bg-white">
                    <div className="max-w-[1360px] mx-auto">
                        <div className="rounded-3xl px-8 py-14 text-center" style={{background: 'linear-gradient(135deg, #0E254B 0%, #1a3a6b 50%, #0E254B 100%)'}}>
                            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-yellow-400 text-yellow-900 text-[11px] font-bold uppercase tracking-widest mb-5">
                                Deadline: December 31, 2026
                            </span>
                            <h2 className="font-extrabold text-[32px] sm:text-[42px] text-white leading-tight tracking-tight">
                                Ready to Apply for AY 2026–2027?
                            </h2>
                            <p className="text-white/80 text-[15px] mt-3 mb-8 max-w-xl mx-auto">
                                Submit your requirements online in minutes and track your verification progress anytime on E-NEAP.
                            </p>
                            <div className="flex flex-wrap items-center justify-center gap-4">
                                <button
                                    onClick={() => openModal('apply')}
                                    className="px-8 py-3.5 rounded-xl bg-white text-[#0E254B] font-bold text-[15px] hover:bg-slate-100 transition-all cursor-pointer shadow-lg"
                                >
                                    Start Your Application →
                                </button>
                                <button
                                    onClick={() => openModal('track')}
                                    className="px-8 py-3.5 rounded-xl border-2 border-white/60 text-white font-bold text-[15px] hover:bg-white/10 transition-all cursor-pointer"
                                >
                                    Track Reference Code
                                </button>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── FOOTER ── */}
                <footer className="bg-[#091A36] text-slate-300 border-t border-[#1a3260]">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12 py-14">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">

                            {/* Col 1 */}
                            <div className="space-y-4">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0">
                                        <img src="/images/logo.png" alt="E-NEAP Logo" className="w-full h-full object-contain" />
                                    </div>
                                    <div>
                                        <div className="font-extrabold text-white text-[18px]">E-NEAP</div>
                                        <div className="text-[11px] text-slate-400">Naujan Educational Assistance Program</div>
                                    </div>
                                </div>
                                <p className="text-[13px] text-slate-400 leading-relaxed">
                                    Official digital scholarship and student financial aid platform of the Municipal Government of Naujan, Oriental Mindoro.
                                </p>
                                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#163a6e] border border-[#1f4d8f]">
                                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                                    <span className="text-[11px] font-semibold text-slate-300">Portal Systems Operational • AY 2026–2027</span>
                                </div>
                            </div>

                            {/* Col 2 */}
                            <div className="space-y-3">
                                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-4">Portal Links</div>
                                {['About E-NEAP','Platform Features','How It Works','FAQs & Guidelines','Staff & Evaluator Login'].map(link => (
                                    <a key={link} href="#" className="block text-[13.5px] text-slate-400 hover:text-white transition-colors">{link}</a>
                                ))}
                            </div>

                            {/* Col 3 */}
                            <div className="space-y-3">
                                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-4">Municipal Helpdesk</div>
                                <div className="text-[13.5px] text-slate-400 leading-relaxed">
                                    <p>Municipal Hall, Naujan, Oriental Mindoro</p>
                                    <p className="mt-1">Monday – Friday, 8:00 AM – 5:00 PM</p>
                                    <p className="mt-1">neap@naujan.gov.ph</p>
                                    <p className="mt-1">(043) 123-4567</p>
                                </div>
                            </div>
                        </div>

                        <div className="mt-10 pt-6 border-t border-[#1a3260] flex flex-col sm:flex-row items-center justify-between gap-3">
                            <span className="text-[12px] text-slate-500">© 2026 Municipality of Naujan. All rights reserved.</span>
                            <span className="text-[12px] text-slate-500">Data Privacy Act (RA 10173) Compliant Civic Portal</span>
                        </div>
                    </div>
                </footer>

                {/* ── MODAL ── */}
                {modalOpen && (
                    <div onClick={() => setModalOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#091A36]/65 backdrop-blur-sm">
                        <div onClick={e => e.stopPropagation()} className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
                            <div className="p-6">

                                {/* Header */}
                                <div className="flex items-center justify-between mb-5">
                                    <div className="flex items-center gap-3">
                                        <img src="/images/logo.png" alt="E-NEAP" className="w-9 h-9 object-contain" />
                                        <div>
                                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#C92A2A] block">
                                                AY 2026–2027 • Deadline: Dec 31, 2026
                                            </span>
                                            <h3 className="font-extrabold text-lg text-[#0E254B] leading-tight">
                                                {modalTab === 'apply' ? 'Create Student Account' : 'Sign In to Portal'}
                                            </h3>
                                        </div>
                                    </div>
                                    <button onClick={() => setModalOpen(false)} className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0">✕</button>
                                </div>

                                {/* Tabs */}
                                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 mb-5 text-xs font-bold">
                                    {['apply','signin'].map(t => (
                                        <button key={t} onClick={() => setModalTab(t)}
                                            className={`py-2 rounded-lg cursor-pointer transition-all ${modalTab === t ? 'bg-white text-[#0E254B] shadow' : 'text-slate-600 hover:text-[#0E254B]'}`}>
                                            {t === 'apply' ? 'Apply Now' : 'Sign In'}
                                        </button>
                                    ))}
                                </div>

                                {/* Google */}
                                <a href="/auth/google" className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 transition-all text-sm font-semibold text-slate-700 shadow-sm mb-4">
                                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                                    </svg>
                                    Continue with Google
                                </a>

                                <div className="flex items-center gap-2 mb-4">
                                    <div className="flex-1 h-px bg-slate-200" />
                                    <span className="text-[11px] text-slate-400 font-medium">or continue with email</span>
                                    <div className="flex-1 h-px bg-slate-200" />
                                </div>

                                {/* ── APPLY (Register) form ── */}
                                {modalTab === 'apply' && (
                                    <form action="/register" method="POST" className="space-y-3.5">
                                        <input type="hidden" name="_token" value={document.querySelector('meta[name=csrf-token]')?.content ?? ''} />

                                        <div>
                                            <label className="block text-xs font-bold text-[#0E254B] mb-1">Full Name</label>
                                            <input name="name" type="text" required placeholder="Juan Dela Cruz"
                                                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#0E254B]" />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-[#0E254B] mb-1">Email Address</label>
                                            <input name="email" type="email" required placeholder="applicant@email.com"
                                                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#0E254B]" />
                                        </div>

                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs font-bold text-[#0E254B] mb-1">Password</label>
                                                <input name="password" type="password" required placeholder="••••••••"
                                                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#0E254B]" />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-[#0E254B] mb-1">Confirm Password</label>
                                                <input name="password_confirmation" type="password" required placeholder="••••••••"
                                                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#0E254B]" />
                                            </div>
                                        </div>

                                        <p className="text-[11px] text-slate-400 leading-relaxed">
                                            By registering, you agree to the E-NEAP Terms of Service and consent to data collection under RA 10173.
                                        </p>

                                        <button type="submit" className="w-full py-3 rounded-lg bg-[#C92A2A] hover:bg-[#AD2121] text-white font-bold text-sm transition-colors cursor-pointer">
                                            Create Account &amp; Start Application →
                                        </button>

                                        <p className="text-center text-xs text-slate-500">
                                            Already have an account?{' '}
                                            <button type="button" onClick={() => setModalTab('signin')} className="text-[#C92A2A] font-semibold hover:underline cursor-pointer">Sign In</button>
                                        </p>
                                    </form>
                                )}

                                {/* ── SIGN IN form ── */}
                                {modalTab === 'signin' && (
                                    <form action="/login" method="POST" className="space-y-3.5">
                                        <input type="hidden" name="_token" value={document.querySelector('meta[name=csrf-token]')?.content ?? ''} />

                                        <div>
                                            <label className="block text-xs font-bold text-[#0E254B] mb-1">Email Address</label>
                                            <input name="email" type="email" required placeholder="applicant@email.com"
                                                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#0E254B]" />
                                        </div>

                                        <div>
                                            <div className="flex items-center justify-between mb-1">
                                                <label className="block text-xs font-bold text-[#0E254B]">Password</label>
                                                <a href="/forgot-password" className="text-xs text-[#C92A2A] font-medium hover:underline">Forgot password?</a>
                                            </div>
                                            <input name="password" type="password" required placeholder="••••••••"
                                                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#0E254B]" />
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <input name="remember" type="checkbox" id="modal-remember" className="rounded" />
                                            <label htmlFor="modal-remember" className="text-sm text-slate-600">Remember me</label>
                                        </div>

                                        <button type="submit" className="w-full py-3 rounded-lg bg-[#0E254B] hover:bg-[#103B70] text-white font-bold text-sm transition-colors cursor-pointer">
                                            Sign In to Portal →
                                        </button>

                                        <p className="text-center text-xs text-slate-500">
                                            Don't have an account?{' '}
                                            <button type="button" onClick={() => setModalTab('apply')} className="text-[#C92A2A] font-semibold hover:underline cursor-pointer">Apply Now</button>
                                        </p>
                                    </form>
                                )}

                            </div>
                        </div>
                    </div>
                )}

                {/* ── TOAST ── */}
                {toast.show && (
                    <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#0E254B] text-white px-4 py-3 rounded-xl shadow-xl border border-white/15 flex items-center gap-2.5 text-xs sm:text-sm font-medium">
                        <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-[10px] shrink-0">✓</span>
                        {toast.msg}
                    </div>
                )}
            </div>
        </>
    );
}
