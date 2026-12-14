import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { fetchSettings } from '@/lib/data';
import { homePathFor } from '@/lib/roles';
import LandingNav from '@/components/landing/LandingNav';
import IosInstallHint from '@/components/IosInstallHint';
import LandingAuthShell from '@/components/landing/LandingAuthShell';
import { Spinner } from '@/components/Form';
import {
    AuthAlert,
    AuthNotice,
    Checkbox,
    EyeIcon,
    IdCardIcon,
    LockIcon,
    MailIcon,
    StrengthMeter,
    authFieldClass,
    authLabelClass,
} from '@/components/landing/authBits';

const GOLD = '#F4B400';

// 10 requirements for a new application: 7 submitted online in the portal
// (6 camera captures + the LandBank screenshot from the gallery) and 3 handed
// in at the NEAP Office.
const REQUIREMENTS = [
    { label: 'PSA / LCR Birth Certificate',   detail: 'Photocopy of your birth certificate, captured with the camera', note: 'Camera', mode: 'online' },
    { label: 'Certificate of Residency',      detail: 'Recent copy issued by your Punong Barangay in Naujan', note: 'Camera', mode: 'online' },
    { label: "Parent's / Guardian's Government ID", detail: 'Front and back of any valid government-issued ID', note: 'Camera', mode: 'online' },
    { label: 'Selfie with Guardian ID',       detail: 'Your parent or guardian holding their valid ID beside their face', note: 'Camera', mode: 'online' },
    { label: 'Certificate of Enrollment',     detail: 'For the current semester or school year', note: 'Camera', mode: 'online' },
    { label: 'Certificate of Good Moral Character', detail: 'Issued by your school', note: 'Camera', mode: 'online' },
    { label: 'LandBank Account Screenshot',   detail: 'Showing your account name and number — required for college scholars', note: 'Gallery', mode: 'online' },
    { label: 'Accomplished Application Form', detail: 'Printed from your portal, signed, with passport-size photo', note: 'In person', mode: 'office' },
    { label: 'Affidavit of Undertaking',      detail: 'Printed from your portal and signed', note: 'In person', mode: 'office' },
    { label: 'Passport-size ID Picture',      detail: '2×2 picture with white background', note: 'In person', mode: 'office' },
];

const FAQS = [
    {
        q: 'Who can apply for the Naujan Educational Assistance Program?',
        a: 'Online applications through this portal are accepted from Naujan residents enrolled in college. Applicants must also be able to submit the complete documentary requirements.',
    },
    {
        q: 'Do I upload my documents online?',
        a: 'Not all of them. Most supporting documents are submitted online in your portal — six are captured live with your device camera, and the LandBank account screenshot is uploaded from your gallery. The accomplished application form, affidavit of undertaking and passport-size ID picture are handed in person at the NEAP Office.',
    },
    {
        q: 'What requirements do I need to prepare?',
        a: 'Seven online requirements: birth certificate, certificate of residency, parent or guardian government ID (front and back), a selfie of your parent or guardian holding that ID, certificate of enrollment, certificate of good moral character, and a LandBank account screenshot. Three in-person requirements: accomplished application form, affidavit of undertaking and a 2×2 ID picture. Bring originals for verification at the office.',
    },
    {
        q: 'How do I know if my requirements were received?',
        a: 'Sign in to your account and open Requirements or Tracking. Every document recorded by NEAP staff appears there as received or verified, and any missing or invalid document is flagged so you can bring a replacement.',
    },
    {
        q: 'When is the deadline for applications?',
        a: 'Applications and complete requirements must be submitted on or before the announced deadline. Check the deadline shown on this page and in your student dashboard — late submissions are not accepted.',
    },
    {
        q: 'How much assistance will I receive, and how is it released?',
        a: 'Approved college scholars receive a fixed per-semester benefit. Benefits are released after all requirements are verified and must be claimed personally at the NEAP Office with a valid ID.',
    },
];

export default function Landing() {
    const navigate = useNavigate();
    const location = useLocation();
    const { signIn, signUp } = useAuth();
    const [settings, setSettings] = useState({});
    const [modalOpen, setModalOpen] = useState(false);
    const [modalTab, setModalTab] = useState('apply');
    const [showSigninPassword, setShowSigninPassword] = useState(false);
    const [showApplyPassword, setShowApplyPassword] = useState(false);
    const [showApplyConfirm, setShowApplyConfirm] = useState(false);
    const [applyPassword, setApplyPassword] = useState('');
    const [faqOpen, setFaqOpen] = useState(0);
    const [activeStep, setActiveStep] = useState(0);
    const [authError, setAuthError] = useState('');
    const [authNotice, setAuthNotice] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        fetchSettings().then(setSettings).catch(() => {});
    }, []);

    const academicYear = settings.academic_year ?? '2026–2027';
    const officeHours = settings.office_hours ?? 'Mon–Fri, 8:00 AM – 5:00 PM';
    const college = Number(settings.college_benefit ?? 2500);
    const peso = (value) => `₱${Number(value).toLocaleString('en-PH')}`;

    const deadlineDate = new Date(`${settings.application_deadline ?? '2026-12-31'}T00:00:00`);
    const hasDeadline = !Number.isNaN(deadlineDate.getTime());
    const deadlineLabel = hasDeadline
        ? deadlineDate.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })
        : 'the announced deadline';
    const deadlineShort = hasDeadline
        ? deadlineDate.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
        : 'To be announced';

    const openModal = (tab) => {
        setModalTab(tab === 'signin' ? 'signin' : 'apply');
        setAuthError('');
        setAuthNotice('');
        setModalOpen(true);
    };

    const closeModal = () => {
        setModalOpen(false);
        setAuthError('');
        setAuthNotice('');
    };

    // A hash that changes while the page is already open still opens the
    // matching tab, but loading the landing page never opens the panel by
    // itself — the visitor chooses to sign in or apply.
    useEffect(() => {
        const openFromHash = () => {
            const hash = window.location.hash;
            if (hash === '#signin' || hash === '#apply') {
                setModalTab(hash === '#signin' ? 'signin' : 'apply');
                setModalOpen(true);
            }
        };
        window.addEventListener('hashchange', openFromHash);
        return () => window.removeEventListener('hashchange', openFromHash);
    }, []);

    // Other screens can hand over a panel to open (e.g. "Back to sign in" or the
    // reset-password confirmation). Consume the hand-off immediately so a
    // refresh of the landing page does not reopen it.
    useEffect(() => {
        const requestedTab = location.state?.authModal;
        const notice = location.state?.notice;
        if (!notice && requestedTab !== 'signin' && requestedTab !== 'apply') return;

        setModalTab(requestedTab === 'apply' ? 'apply' : 'signin');
        setAuthError('');
        setAuthNotice(notice ?? '');
        setModalOpen(true);

        const historyState = window.history.state;
        if (historyState && historyState.usr) {
            window.history.replaceState({ ...historyState, usr: null }, '');
        }
    }, [location.state]);

    // Lock page scroll and close on Escape while the auth modal is floating.
    useEffect(() => {
        if (!modalOpen) return undefined;

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const onKeyDown = (event) => {
            if (event.key === 'Escape') setModalOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [modalOpen]);

    const handleSignIn = async (event) => {
        event.preventDefault();
        setAuthError('');
        setAuthNotice('');
        setBusy(true);
        const data = new FormData(event.currentTarget);
        try {
            const profile = await signIn(String(data.get('email') ?? ''), String(data.get('password') ?? ''));
            closeModal();
            // The panel is decided by the account role, never by where the visitor came from.
            // With no profile/role yet, "/" shows the retry screen instead of
            // guessing the student panel.
            navigate(profile?.role ? homePathFor(profile.role) : '/', { replace: true });
        } catch (signInError) {
            setAuthError(signInError.message);
        } finally {
            setBusy(false);
        }
    };

    const handleRegister = async (event) => {
        event.preventDefault();
        setAuthError('');
        setAuthNotice('');
        const data = new FormData(event.currentTarget);
        const password = String(data.get('password') ?? '');
        const confirmation = String(data.get('password_confirmation') ?? '');

        if (password.length < 8) {
            setAuthError('Choose a password with at least 8 characters.');
            return;
        }
        if (password !== confirmation) {
            setAuthError('The passwords do not match.');
            return;
        }

        setBusy(true);
        try {
            const result = await signUp({
                fullName: String(data.get('name') ?? ''),
                studentIdNo: String(data.get('student_id_no') ?? ''),
                email: String(data.get('email') ?? ''),
                password,
            });
            if (result.needsConfirmation) {
                setAuthNotice('Account created. Open the confirmation link we emailed you, then sign in. If the email has not arrived after an hour, do not register again — contact the NEAP Office to activate your account.');
                return;
            }
            closeModal();
            navigate(result.profile?.role ? homePathFor(result.profile.role) : '/', { replace: true });
        } catch (signUpError) {
            setAuthError(signUpError.message);
        } finally {
            setBusy(false);
        }
    };

    const steps = [
        {
            n: '01',
            title: 'Create your account',
            desc: 'Register with your name, Student ID / LRN, email, and password. One account tracks your application from start to finish.',
            panel: 'Account & profile',
            status: 'Registered',
            chip: 'Account Created',
        },
        {
            n: '02',
            title: 'Complete the online application',
            desc: 'Fill out all 6 steps of the form, review your answers, and submit. Print the application form and affidavit right after.',
            panel: 'Online application',
            status: 'Submitted',
            chip: 'Application Submitted',
        },
        {
            n: '03',
            title: 'Submit requirements at the NEAP Office',
            desc: 'Bring the originals and photocopies during office hours. Staff record each document in the system as received.',
            panel: 'Document verification',
            status: 'Received',
            chip: 'Requirements Received',
        },
        {
            n: '04',
            title: 'Track status and claim your benefit',
            desc: 'Follow verification in your portal. Once approved, claim your assistance personally at the NEAP Office with a valid ID.',
            panel: 'Benefit release',
            status: 'Released',
            chip: 'Approved / Released',
        },
    ];

    const progress = [25, 50, 75, 100];

    const features = [
        {
            title: 'Guided 6-step application',
            chip: '6 steps',
            desc: 'Personal information, educational background, family background, requirements checklist, declaration, and final review — all in one guided form.',
            icon: <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5.586a1 1 0 0 1 .707.293l5.414 5.414a1 1 0 0 1 .293.707V19a2 2 0 0 1-2 2Z" />,
        },
        {
            title: 'Official forms, print-ready',
            chip: 'PDF',
            desc: 'Print your accomplished NEAP application form and Affidavit of Undertaking directly from the portal before visiting the office.',
            icon: <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />,
        },
        {
            title: 'Requirement tracking',
            chip: '10 requirements',
            desc: 'Most documents are captured or uploaded in the portal; the printed form, affidavit and ID picture are received at the NEAP Office. Every submission is tracked.',
            icon: <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />,
        },
        {
            title: 'Real-time status updates',
            chip: 'Live status',
            desc: 'See every stage of your application and read announcements from the NEAP Office in one place.',
            icon: <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />,
        },
        {
            title: 'Submit every semester',
            chip: 'Each term',
            desc: 'Scholars submit a complete application and all requirements every semester. Saved information pre-fills the form so you never start from scratch.',
            icon: <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />,
        },
        {
            title: 'Secure student accounts',
            chip: 'Private',
            desc: 'Your personal and family information is only accessible through your signed-in account and is handled under the Data Privacy Act.',
            icon: <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />,
        },
    ];

    return (
        <>
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
                html { scroll-behavior: smooth; }
                #about, #benefits, #how-it-works, #requirements, #faqs { scroll-margin-top: 96px; }
            `}</style>

            <div className="bg-[#F4F6F9] text-slate-800 font-sans antialiased overflow-x-hidden" style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}>

                <LandingNav
                    onSignIn={() => openModal('signin')}
                    onApply={() => openModal('apply')}
                />

                <IosInstallHint variant="floating" />

                {/* ── HERO ── */}
                <section className="relative overflow-hidden bg-[#F4F6F9] pt-24 lg:pt-28 pb-16 lg:pb-20 border-b border-slate-200">

                    {/* SVG geometric backdrop */}
                    <svg className="hidden lg:block pointer-events-none absolute inset-0 w-full h-full z-0" viewBox="0 0 1440 660" preserveAspectRatio="none" aria-hidden="true">
                        <rect width="1440" height="600" fill="#F4F6F9" />
                        <polygon points="0,245 315,0 640,0 140,660 0,660" fill="#ECEFF4" opacity="0.7" />
                        <polygon points="560,0 715,0 915,660 740,660" fill="#E3E8F0" />
                        <polygon points="0,0 315,0 0,245" fill="#DCE2EC" />
                        <polygon points="0,0 295,0 0,228" fill="#C92A2A" />
                        <polygon points="0,228 66,188 0,146" fill={GOLD} />
                        <polygon points="695,0 755,0 965,660 895,660" fill="#C92A2A" />
                        <polygon points="662,0 690,0 892,660 862,660" fill={GOLD} />
                    </svg>

                    {/* Mobile gold + red wedge */}
                    <div className="lg:hidden pointer-events-none absolute top-0 left-0 w-56 h-40 bg-[#C92A2A] z-0" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />
                    <div className="lg:hidden pointer-events-none absolute top-0 left-0 w-36 h-28 bg-[#F4B400] z-0" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />

                    {/* Right navy panel + graduation photo */}
                    <div className="hidden lg:block absolute inset-y-0 right-0 w-[49%] bg-[#0D2B52] z-0 overflow-hidden" style={{ clipPath: 'polygon(2% 0, 100% 0, 100% 100%, 31% 100%)' }}>
                        <img
                            src="/images/graduation.jpeg"
                            alt="Graduating students tossing caps"
                            className="w-full h-full object-cover object-center"
                        />
                        <div className="absolute inset-0" style={{ background: 'rgba(13,43,82,0.72)' }} />
                    </div>

                    {/* Bottom sweep */}
                    <svg className="hidden lg:block pointer-events-none absolute bottom-0 right-0 w-[64%] h-[165px] z-10" viewBox="0 0 920 165" preserveAspectRatio="none" aria-hidden="true">
                        <path d="M 95,6 Q 470,52 920,80 L 920,118 L 185,165 Z" fill={GOLD} />
                        <path d="M 130,42 Q 480,80 920,110 L 920,165 L 220,165 Z" fill="#C92A2A" />
                        <path d="M 165,82 Q 500,110 920,133 L 920,165 L 240,165 Z" fill="#F3D4D6" />
                        <path d="M 205,120 Q 530,138 920,152 L 920,165 L 260,165 Z" fill="#FFFFFF" />
                    </svg>

                    {/* Hero content */}
                    <div className="relative z-20 max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12 w-full">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-6 items-center">

                            {/* Left */}
                            <div className="lg:col-span-6 space-y-6 text-left">

                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F4B400] text-[#0E254B] text-[12px] font-extrabold tracking-wide shadow-sm">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#0E254B]" />
                                    Applications Open • AY {academicYear}
                                </div>

                                <div>
                                    <h1 className="font-extrabold text-[38px] sm:text-[48px] xl:text-[52px] tracking-tight leading-[1.12]">
                                        <span className="block text-[#0E254B]">Naujan Educational</span>
                                        <span className="block text-[#C92A2A] mt-0.5">Assistance Program</span>
                                    </h1>
                                    <span className="block w-28 h-1.5 rounded-full bg-[#F4B400] mt-4" />
                                </div>

                                <p className="text-[#334155] text-[15px] sm:text-[16.5px] leading-[1.6] max-w-[540px]">
                                    Financial assistance for Naujan students enrolled in college. Apply online, submit most
                                    requirements through the portal, then bring the printed form and ID picture to the NEAP Office.
                                    Track every step here — from application to release.
                                </p>

                                {/* Benefit card — phone */}
                                <div className="grid grid-cols-1 gap-3 lg:hidden">
                                    <div className="rounded-xl bg-gradient-to-br from-[#F7C23A] to-[#F4B400] px-3.5 py-3 text-[#0E254B] shadow-sm">
                                        <div className="flex items-center gap-1.5">
                                            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M4.26 10.147a60.438 60.438 0 0 0-.491 6.347A48.62 48.62 0 0 1 12 20.904a48.62 48.62 0 0 1 8.232-4.41 60.46 60.46 0 0 0-.491-6.347m-15.482 0a50.636 50.636 0 0 0-2.658-.813A59.906 59.906 0 0 1 12 3.493a59.903 59.903 0 0 1 10.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.717 50.717 0 0 1 12 13.489a50.702 50.702 0 0 1 7.74-3.342M6.75 15a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm0 0v-3.675A55.378 55.378 0 0 1 12 8.443m-7.007 11.55A5.981 5.981 0 0 0 6.75 15.75v-1.5" />
                                            </svg>
                                            <span className="text-[9.5px] font-extrabold uppercase tracking-[0.12em]">College</span>
                                        </div>
                                        <p className="mt-1.5 text-[21px] font-extrabold leading-none">{peso(college)}</p>
                                        <p className="mt-1 text-[10.5px] font-semibold opacity-75">/ semester</p>
                                    </div>
                                </div>

                                {/* Benefit chip — desktop */}
                                <div className="hidden lg:flex lg:flex-wrap lg:gap-3">
                                    <div className="flex items-center gap-2.5 rounded-xl bg-[#F4B400] px-4 py-2.5 text-[#0E254B] shadow-sm">
                                        <span className="text-[10px] font-extrabold uppercase tracking-widest">College</span>
                                        <span className="text-[18px] font-extrabold leading-none">{peso(college)}</span>
                                        <span className="text-[10.5px] font-semibold opacity-75">/ semester</span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-[1.15fr_1fr] items-center gap-2.5 pt-1 lg:flex lg:flex-wrap lg:gap-3.5">
                                    <button onClick={() => openModal('apply')} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C92A2A] px-3 py-3 text-[13px] font-semibold text-white shadow-md transition-all hover:bg-[#AD2121] cursor-pointer lg:gap-2 lg:px-6 lg:py-3.5 lg:text-[14.5px]">
                                        Start Your Application <span className="text-base leading-none">→</span>
                                    </button>
                                    <button onClick={() => openModal('signin')} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white/90 px-3 py-3 text-[13px] font-semibold text-[#0E254B] transition-all hover:border-[#0E254B] hover:bg-white cursor-pointer lg:gap-0 lg:px-6 lg:py-3.5 lg:text-[14.5px]">
                                        <span className="[&_svg]:h-3.5 [&_svg]:w-3.5 lg:hidden"><LockIcon /></span>
                                        Sign In to Portal
                                    </button>
                                </div>

                                {/* Trust list — boxed on phones, inline on desktop */}
                                <div className="space-y-2.5 rounded-xl border border-slate-200/70 bg-[#EEF2F7] p-3.5 lg:hidden">
                                    {['Online application in 6 steps', 'Most requirements submitted online', 'Track your status anytime'].map((item) => (
                                        <div key={item} className="flex items-center gap-2.5">
                                            <svg className="h-3.5 w-3.5 shrink-0 text-[#E3A008]" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                            </svg>
                                            <span className="text-[12px] font-medium text-slate-600">{item}</span>
                                        </div>
                                    ))}
                                </div>
                                <div className="hidden pt-3 lg:flex lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-2.5 lg:text-[12px] lg:font-medium lg:text-slate-600">
                                    <div className="flex items-center gap-1.5">
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#F4B400]" />
                                        Online application in 6 steps
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#F4B400]" />
                                        Most requirements submitted online
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#F4B400]" />
                                        Track your status anytime
                                    </div>
                                </div>
                            </div>

                            {/* Right — phone mockup */}
                            <div className="lg:col-span-6 relative flex items-center justify-center py-8">

                                <div className="lg:hidden absolute inset-0 rounded-3xl bg-gradient-to-br from-[#0D2B52] via-[#143D73] to-[#C92A2A] overflow-hidden shadow-xl">
                                    <img src="/images/graduation.jpeg" alt="Graduation" className="w-full h-full object-cover opacity-30" />
                                </div>

                                <div className="relative select-none" style={{ width: '300px', marginTop: '40px' }}>

                                    <div className="phone-3d-assembly relative z-20">
                                        <div style={{
                                            borderRadius: '44px',
                                            background: 'linear-gradient(145deg, #cbd5e1 0%, #64748b 35%, #334155 75%, #94a3b8 100%)',
                                            padding: '5px 5px 20px',
                                            boxShadow: '4px 5px 0 #6d819c, 7px 9px 0 #4a5d78, 9px 11px 1px #2d3c52, -12px 26px 46px -8px rgba(9,26,54,0.45), 0 12px 24px -6px rgba(9,26,54,0.28)',
                                            position: 'relative',
                                        }}>
                                            <div style={{ position: 'absolute', right: '-7px', top: '100px', width: '3px', height: '48px', background: '#94a3b8', borderRadius: '0 2px 2px 0' }} />
                                            <div style={{ position: 'absolute', left: '-7px', top: '80px', width: '3px', height: '32px', background: '#94a3b8', borderRadius: '2px 0 0 2px' }} />
                                            <div style={{ position: 'absolute', left: '-7px', top: '122px', width: '3px', height: '32px', background: '#94a3b8', borderRadius: '2px 0 0 2px' }} />

                                            <div style={{ borderRadius: '40px', background: '#0a0e17', padding: '6px', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.12)' }}>
                                                <div style={{ borderRadius: '34px', overflow: 'hidden', background: '#f8fafc' }}>

                                                    <div style={{ position: 'relative', zIndex: 10, background: '#C92A2A', paddingTop: '14px' }}>
                                                        <div style={{ position: 'absolute', top: '8px', left: '50%', transform: 'translateX(-50%)', width: '88px', height: '18px', background: '#0a0e17', borderRadius: '12px' }} />
                                                    </div>

                                                    <div style={{ background: '#C92A2A', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 18px 8px', fontSize: '11px', fontWeight: 700 }}>
                                                        <span>9:41</span>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                                            <svg width="13" height="13" viewBox="0 0 24 16" fill="white"><rect x="0" y="8" width="4" height="8" rx="1" /><rect x="6" y="4" width="4" height="12" rx="1" /><rect x="12" y="0" width="4" height="16" rx="1" /><rect x="18" y="2" width="4" height="14" rx="1" /></svg>
                                                            <div style={{ width: '18px', height: '9px', border: '1.5px solid rgba(255,255,255,0.8)', borderRadius: '3px', padding: '1.5px' }}>
                                                                <div style={{ width: '100%', height: '100%', background: 'white', borderRadius: '1px' }} />
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div style={{ background: '#C92A2A', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 16px 12px' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                            <div style={{ width: '24px', height: '24px', background: '#103263', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                                                                <img src="/images/logo.png" alt="E-NEAP" style={{ width: '18px', height: '18px', objectFit: 'contain' }} />
                                                            </div>
                                                            <span style={{ fontSize: '14px', fontWeight: 700 }}>E-NEAP Portal</span>
                                                        </div>
                                                        <svg width="17" height="17" fill="none" stroke="white" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" /></svg>
                                                    </div>

                                                    <div style={{ background: '#f1f5f9', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px', minHeight: '440px' }}>

                                                        <div style={{ background: 'white', borderRadius: '12px', padding: '11px 13px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', border: '1px solid #e2e8f0' }}>
                                                            <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#0E254B', marginBottom: '7px' }}>Application Status:</div>
                                                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '20px', padding: '3px 10px', fontSize: '11px', fontWeight: 700, color: '#065f46' }}>
                                                                <span style={{ width: '14px', height: '14px', background: '#059669', borderRadius: '50%', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px' }}>✓</span>
                                                                Approved
                                                            </div>
                                                        </div>

                                                        <div style={{ background: 'white', borderRadius: '12px', padding: '11px 13px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', border: '1px solid #e2e8f0' }}>
                                                            <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#0E254B', marginBottom: '8px' }}>Requirements on File</div>
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingLeft: '16px', position: 'relative' }}>
                                                                <div style={{ position: 'absolute', left: '5px', top: '2px', bottom: '2px', width: '1.5px', background: '#a7f3d0' }} />
                                                                {['Application Form', 'Certificate of Enrollment', 'Certificate of Residency'].map((doc) => (
                                                                    <div key={doc} style={{ display: 'flex', alignItems: 'center', gap: '5px', position: 'relative' }}>
                                                                        <span style={{ position: 'absolute', left: '-16px', width: '13px', height: '13px', background: '#059669', borderRadius: '50%', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '8px', fontWeight: 700 }}>✓</span>
                                                                        <span style={{ fontSize: '10.5px', color: '#374151', fontWeight: 500 }}>{doc}</span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                            <div style={{ marginTop: '10px', background: '#0E3A6E', color: 'white', borderRadius: '8px', padding: '6px 0', fontSize: '11px', fontWeight: 700, textAlign: 'center' }}>
                                                                Track Status
                                                            </div>
                                                        </div>

                                                        <div style={{ background: 'white', borderRadius: '12px', padding: '10px 13px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', border: '1px solid #e2e8f0', display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                                                            <div style={{ width: '26px', height: '26px', background: '#fef3c7', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                                <svg width="14" height="14" fill="#f59e0b" viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7v4.29l-1.71 1.7A1 1 0 0 0 4 16.7h16a1 1 0 0 0 .71-1.71L19 13.29V9a7 7 0 0 0-7-7zm0 20a3 3 0 0 0 2.83-2H9.17A3 3 0 0 0 12 22z" /></svg>
                                                            </div>
                                                            <div style={{ flex: 1 }}>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                                                                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#0E254B' }}>Status Updated</span>
                                                                    <span style={{ fontSize: '9px', color: '#94a3b8' }}>1m ago</span>
                                                                </div>
                                                                <span style={{ fontSize: '9.5px', color: '#64748b' }}>Your requirements were recorded at the NEAP Office.</span>
                                                            </div>
                                                        </div>

                                                        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '4px', paddingBottom: '6px' }}>
                                                            <div style={{ width: '80px', height: '5px', background: 'rgba(15,23,42,0.75)', borderRadius: '4px' }} />
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Floating cards */}
                                    <div className="float-a ref-float-card absolute z-30 top-[100px] -right-[110px] px-3 py-2 rounded-xl hidden lg:flex items-center gap-2">
                                        <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                                            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                                        </span>
                                        <span className="text-[12px] font-bold text-[#0E254B] whitespace-nowrap">
                                            Status: <span className="text-emerald-600">Verified</span>
                                        </span>
                                    </div>

                                    <div className="float-b ref-float-card absolute z-30 bottom-[120px] -left-[140px] px-3.5 py-3 rounded-xl w-[160px] border-t-4 border-[#F4B400] hidden lg:block">
                                        <div className="font-bold text-[12px] text-[#0E254B]">Application Portal</div>
                                        <div className="text-[10px] font-medium text-slate-500 mt-1">AY {academicYear}</div>
                                        <div className="text-[10px] font-semibold text-slate-700 mt-0.5">Deadline: {deadlineShort}</div>
                                    </div>

                                    <div className="float-a ref-float-card absolute z-30 bottom-[50px] -right-[120px] px-3 py-2 rounded-xl hidden lg:flex items-center gap-2">
                                        <span className="w-5 h-5 rounded-full bg-[#C92A2A] text-white flex items-center justify-center font-extrabold text-[11px] shrink-0">!</span>
                                        <span className="text-[12px] font-bold text-[#0E254B] whitespace-nowrap">Application Received!</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── KEY FACTS BAR ── */}
                <div className="relative z-30 -mt-10 px-4 sm:px-8 lg:px-16">
                    <div className="max-w-[1100px] mx-auto bg-white rounded-2xl shadow-xl border border-slate-200/80">
                        <div className="grid grid-cols-3 divide-x divide-slate-100">
                            {[
                                { value: peso(college), label: 'College benefit per semester', gold: true },
                                { value: '10', label: 'Requirements for new applicants', gold: false },
                                { value: deadlineShort, label: 'Application deadline', gold: true },
                            ].map((s, i) => (
                                <div key={i} className="px-3.5 py-5 sm:px-6">
                                    <div className={`w-8 h-1.5 rounded-full mb-3 ${s.gold ? 'bg-[#F4B400]' : 'bg-[#0E254B]'}`} />
                                    <div className="font-extrabold text-[21px] text-[#0E254B] leading-tight">{s.value}</div>
                                    <div className="text-[11.5px] text-slate-500 font-medium mt-1 leading-snug">{s.label}</div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* ── ABOUT ── */}
                <section id="about" className="bg-[#F4F6F9] py-20 border-b border-slate-200">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">

                            <div className="space-y-6">
                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#C92A2A] text-white text-[11px] font-bold uppercase tracking-widest">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#F4B400]" />
                                    About the Program • AY {academicYear}
                                </div>

                                <div className="flex flex-col lg:flex-row lg:items-start lg:gap-6">
                                    <h2 className="font-extrabold text-[32px] sm:text-[38px] leading-[1.15] text-[#0E254B] tracking-tight lg:w-[58%] shrink-0">
                                        Educational assistance for every qualified Naujan student
                                    </h2>
                                    <p className="text-slate-600 text-[14.5px] leading-relaxed mt-4 lg:mt-1">
                                        E-NEAP is the official portal of the Municipal Government of Naujan for the
                                        Educational Assistance Program. It guides you through the application, receives most
                                        requirements online, logs the documents you bring to the office, and keeps you updated until
                                        your benefit is released.
                                    </p>
                                </div>

                                <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
                                    <div className="flex items-center gap-2">
                                        <div className="w-7 h-7 rounded-lg bg-[#F4B400] flex items-center justify-center shrink-0 overflow-hidden">
                                            <img src="/images/logo.png" alt="E-NEAP" className="w-5 h-5 object-contain" />
                                        </div>
                                        <span className="text-[11px] font-bold uppercase tracking-widest text-[#C92A2A]">How the process works</span>
                                    </div>

                                    <div className="space-y-4">
                                        {[
                                            { title: 'Apply online at your own pace', desc: 'Complete the guided application from any phone or computer.' },
                                            { title: 'Submit most requirements online', desc: 'Capture the supporting documents with your camera and upload the LandBank screenshot from your gallery.' },
                                            { title: 'Finish at the NEAP Office', desc: 'Bring the printed form, signed affidavit and ID picture to the office for staff verification.' },
                                            { title: 'Track everything in one account', desc: 'See received documents, verification results, and release updates in your portal.' },
                                        ].map((item, i) => (
                                            <div key={item.title} className="flex items-start gap-3">
                                                <div className="w-7 h-7 rounded-full bg-[#F4B400]/20 text-[#0E254B] flex items-center justify-center text-[11px] font-extrabold shrink-0 mt-0.5">
                                                    {i + 1}
                                                </div>
                                                <div>
                                                    <div className="font-bold text-[14px] text-[#0E254B]">{item.title}</div>
                                                    <p className="text-[12.5px] text-slate-500 leading-relaxed mt-0.5">{item.desc}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Good to know</span>
                                <h3 className="font-extrabold text-[20px] text-[#0E254B]">Simple answers, before you start</h3>

                                <div className="space-y-3">
                                    {[
                                        { q: 'How do I apply?', a: 'Create an account, complete the 6-step online form, then submit most requirements through your portal and finish the rest at the NEAP Office.' },
                                        { q: 'Do I need to upload files?', a: 'Not all of them. Six documents are captured live with your camera and the LandBank screenshot is uploaded from your gallery. The printed application form, affidavit and passport-size ID picture are handed in at the NEAP Office — you can print the forms from your portal.' },
                                        { q: 'What if I am already a scholar?', a: 'Scholars submit a complete application and all requirements each semester. There is no separate renewal form — your saved information pre-fills the application.' },
                                        { q: 'How will I know if I am approved?', a: 'Your dashboard and tracking page show your application status, and announcements are posted in your portal.' },
                                    ].map((item) => (
                                        <div key={item.q} className="rounded-xl bg-[#F4F6F9] border border-slate-200 p-3.5">
                                            <div className="font-bold text-[13px] text-[#0E254B]">{item.q}</div>
                                            <p className="text-[11.5px] text-slate-500 leading-snug mt-1">{item.a}</p>
                                        </div>
                                    ))}
                                </div>

                                <div className="rounded-xl bg-[#FFF3C4] border border-[#F4B400]/70 p-3.5">
                                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#8a6400] mb-1">Deadline</div>
                                    <div className="font-extrabold text-[15px] text-[#0E254B]">{deadlineLabel}</div>
                                    <p className="text-[11.5px] text-slate-600 mt-1 leading-snug">Submit your online application and complete requirements before this date.</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── BENEFITS ── */}
                <section id="benefits" className="py-20 bg-white border-b border-slate-200">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="max-w-2xl mb-12">
                            <span className="inline-block px-3.5 py-1 rounded-full bg-[#FFF3C4] text-[#8a6400] text-[10px] font-bold uppercase tracking-widest mb-3">Scholarship Benefits</span>
                            <h2 className="font-extrabold text-[32px] sm:text-[38px] text-[#0E254B] tracking-tight leading-tight">
                                How much assistance can you receive?
                            </h2>
                            <p className="text-slate-500 mt-3 text-[15px] leading-relaxed">
                                Approved college scholars receive a fixed benefit per semester. Amounts are set by the
                                NEAP Office for AY {academicYear} and are released only after all requirements are verified.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            <div className="lg:col-span-2 grid grid-cols-1 gap-6">
                                {[
                                    { tier: 'College / University', who: 'Undergraduate students', amount: college, accent: 'border-[#0E254B]' },
                                ].map((tier) => (
                                    <div key={tier.tier} className={`rounded-2xl border-2 ${tier.accent} bg-white p-6 shadow-sm`}>
                                        <div className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-400">{tier.tier}</div>
                                        <div className="text-[13px] text-slate-500 mt-1">{tier.who}</div>
                                        <div className="mt-5 flex items-end gap-1">
                                            <span className="text-[38px] font-extrabold text-[#0E254B] leading-none">{peso(tier.amount)}</span>
                                            <span className="text-[12px] font-semibold text-slate-400 mb-1">/ semester</span>
                                        </div>
                                        <div className="mt-4 h-1.5 rounded-full bg-[#F4B400]/40">
                                            <div className="h-full w-2/3 rounded-full bg-[#F4B400]" />
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="rounded-2xl bg-[#F4F6F9] border border-slate-200 p-6">
                                <h3 className="font-bold text-[#0E254B] mb-4">Payment notes</h3>
                                <ul className="space-y-3">
                                    {[
                                        'Benefits are released per semester after verification of all requirements.',
                                        'Claim your benefit personally at the NEAP Office with a valid ID.',
                                        'Benefits are non-transferable and cannot be claimed by a representative.',
                                        'Failure to complete the service obligation delays the next release.',
                                        'Release schedules depend on the availability of municipal funds.',
                                    ].map((note, i) => (
                                        <li key={i} className="flex items-start gap-2.5 text-[12.5px] text-slate-600 leading-relaxed">
                                            <span className="w-4 h-4 rounded-full bg-[#F4B400] text-[#0E254B] flex items-center justify-center text-[9px] font-extrabold shrink-0 mt-0.5">
                                                {i + 1}
                                            </span>
                                            {note}
                                        </li>
                                    ))}
                                </ul>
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
                                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F4B400] text-[#0E254B] text-[11px] font-bold uppercase tracking-widest">
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#0E254B]" />
                                        Application cycle
                                    </div>
                                    <h2 className="font-extrabold text-[28px] sm:text-[32px] text-white leading-tight">
                                        AY {academicYear} Program Calendar
                                    </h2>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 lg:w-[62%]">
                                    {[
                                        { phase: 'Phase 01', status: 'Open now', title: 'Online application', date: `Until ${deadlineLabel}` },
                                        { phase: 'Phase 02', status: 'Ongoing', title: 'Face-to-face submission', date: `NEAP Office • ${officeHours}` },
                                        { phase: 'Phase 03', status: 'Scheduled', title: 'Verification & release', date: 'Updates posted in your portal' },
                                    ].map((ph) => (
                                        <div key={ph.phase} className="bg-[#163a6e] rounded-2xl p-5 space-y-2 border-t-2 border-[#F4B400]/80">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{ph.phase}</span>
                                                <span className="text-[10px] font-bold text-[#F4B400] uppercase">{ph.status}</span>
                                            </div>
                                            <div className="font-bold text-[14px] text-white">{ph.title}</div>
                                            <div className="text-[12px] text-slate-300 leading-snug">{ph.date}</div>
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
                            <span className="inline-block px-3.5 py-1 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-3">What the portal does</span>
                            <h2 className="font-extrabold text-[32px] sm:text-[38px] text-[#0E254B] tracking-tight leading-tight">
                                One account from application to release
                            </h2>
                            <p className="text-slate-500 mt-3 text-[15px]">
                                Everything a Naujan applicant or scholar needs — clearly explained and easy to follow.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                            {features.map((f) => (
                                <div key={f.title} className="bg-white rounded-2xl p-6 border border-slate-200 hover:shadow-lg transition-all">
                                    <div className="flex items-start justify-between mb-4">
                                        <div className="w-11 h-11 rounded-xl bg-[#0E254B] text-white flex items-center justify-center">
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">{f.icon}</svg>
                                        </div>
                                        <span className="px-2.5 py-1 rounded-full bg-[#FFF3C4] text-[#8a6400] text-[10px] font-bold uppercase tracking-wider">{f.chip}</span>
                                    </div>
                                    <h3 className="font-bold text-[16px] text-[#0E254B] mb-2">{f.title}</h3>
                                    <p className="text-[13.5px] text-slate-500 leading-relaxed">{f.desc}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* ── HOW IT WORKS ── */}
                <section id="how-it-works" className="py-20 bg-[#F4F6F9] border-b border-slate-200">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">

                            <div className="space-y-6">
                                <div>
                                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-4">
                                        Step by step
                                    </div>
                                    <div className="flex flex-col lg:flex-row lg:items-start lg:gap-5">
                                        <h2 className="font-extrabold text-[30px] sm:text-[36px] text-[#0E254B] leading-tight tracking-tight lg:w-1/2 shrink-0">
                                            How it works in 4 simple steps
                                        </h2>
                                        <p className="text-slate-500 text-[14px] leading-relaxed mt-3 lg:mt-1">
                                            Click any step to preview how your application looks inside the student portal.
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    {steps.map((step, i) => (
                                        <button
                                            key={step.n}
                                            onClick={() => setActiveStep(i)}
                                            className={`w-full text-left flex items-start gap-4 p-4 rounded-2xl border transition-all cursor-pointer ${
                                                activeStep === i
                                                    ? 'bg-white border-[#0E254B] shadow-md'
                                                    : 'bg-white/60 border-slate-200 hover:border-slate-300 hover:bg-white'
                                            }`}
                                        >
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-extrabold text-[13px] shrink-0 mt-0.5 ${
                                                activeStep === i ? 'bg-[#F4B400] text-[#0E254B]' : 'bg-slate-100 text-slate-500'
                                            }`}>
                                                {step.n}
                                            </div>
                                            <div className="flex-1">
                                                <div className="flex items-center gap-2">
                                                    <span className={`font-bold text-[14px] ${activeStep === i ? 'text-[#0E254B]' : 'text-slate-700'}`}>{step.title}</span>
                                                    {activeStep === i && (
                                                        <span className="px-2 py-0.5 rounded-full bg-[#C92A2A] text-white text-[10px] font-bold">Viewing</span>
                                                    )}
                                                </div>
                                                <p className="text-[12.5px] text-slate-500 mt-0.5 leading-snug">{step.desc}</p>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="bg-[#0E254B] rounded-3xl p-6 text-white space-y-5">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Student portal preview</div>
                                        <div className="text-[12px] font-bold text-slate-300 mt-0.5">
                                            STEP {String(activeStep + 1).padStart(2, '0')} / 04
                                        </div>
                                    </div>
                                    <span className="px-2.5 py-1 rounded-full bg-[#F4B400]/20 border border-[#F4B400]/40 text-[#F4B400] text-[10px] font-bold">
                                        {steps[activeStep].chip}
                                    </span>
                                </div>

                                <div className="bg-[#163a6e] rounded-2xl p-4 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">Applicant reference</span>
                                        <span className="font-mono text-[12px] font-bold text-white">NEAP-2026-08492</span>
                                    </div>

                                    <div>
                                        <div className="flex justify-between text-[11px] text-slate-400 mb-1.5">
                                            <span>Application progress</span>
                                            <span className="font-bold text-white">{progress[activeStep]}%</span>
                                        </div>
                                        <div className="w-full h-2 bg-[#0E254B] rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-[#F4B400] rounded-full transition-all duration-500"
                                                style={{ width: `${progress[activeStep]}%` }}
                                            />
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between pt-1">
                                        <span className="text-[12px] text-slate-300">{steps[activeStep].panel}</span>
                                        <span className="text-[11px] font-bold text-[#F4B400]">✓ {steps[activeStep].status}</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-400 pt-1">
                                        <span>Barangay: Poblacion II, Naujan</span>
                                        <span>Track: College Assistance</span>
                                    </div>
                                </div>

                                <div className="flex gap-3">
                                    <button
                                        onClick={() => setActiveStep((s) => Math.min(s + 1, 3))}
                                        className="flex-1 py-2.5 rounded-xl border border-white/30 text-white text-[13px] font-bold hover:bg-white/10 transition-all cursor-pointer"
                                    >
                                        Next Step →
                                    </button>
                                    <button
                                        onClick={() => openModal('apply')}
                                        className="flex-1 py-2.5 rounded-xl bg-[#C92A2A] text-white text-[13px] font-bold hover:bg-[#AD2121] transition-all cursor-pointer"
                                    >
                                        Start Application
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── REQUIREMENTS ── */}
                <section id="requirements" className="py-20 bg-white border-b border-slate-200">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="grid grid-cols-1 lg:grid-cols-5 gap-10 items-start">

                            <div className="lg:col-span-3">
                                <span className="inline-block px-3.5 py-1 rounded-full bg-[#FFF3C4] text-[#8a6400] text-[10px] font-bold uppercase tracking-widest mb-3">Documentary Requirements</span>
                                <h2 className="font-extrabold text-[32px] sm:text-[38px] text-[#0E254B] tracking-tight leading-tight">
                                    Prepare these 10 requirements
                                </h2>
                                <p className="text-slate-500 mt-3 text-[15px] leading-relaxed max-w-2xl">
                                    These are the requirements for a new application. Most are submitted online in your portal — six captured
                                    with your phone camera and the LandBank screenshot uploaded from your gallery — while the printed form,
                                    affidavit and ID picture are handed in at the NEAP Office.
                                </p>

                                <div className="mt-8">
                                    <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#0E254B]">Submitted online in your portal</p>
                                    <p className="mt-1 text-[12px] text-slate-400">Captured live with your camera — only the LandBank screenshot comes from your gallery.</p>
                                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {REQUIREMENTS.filter((doc) => doc.mode === 'online').map((doc, i) => (
                                            <div key={doc.label} className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-[#F9FAFC]">
                                                <div className="w-6 h-6 rounded-full bg-[#F4B400] text-[#0E254B] flex items-center justify-center text-[10px] font-extrabold shrink-0 mt-0.5">
                                                    {i + 1}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="font-semibold text-[12.5px] text-[#0E254B] leading-snug">{doc.label}</div>
                                                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{doc.detail}</div>
                                                </div>
                                                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mt-0.5">{doc.note}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="mt-8">
                                    <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#0E254B]">Handed in at the NEAP Office</p>
                                    <p className="mt-1 text-[12px] text-slate-400">Printed, signed and brought in person — these are not uploaded online.</p>
                                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {REQUIREMENTS.filter((doc) => doc.mode === 'office').map((doc, i) => (
                                            <div key={doc.label} className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-white">
                                                <div className="w-6 h-6 rounded-full bg-[#0E254B] text-white flex items-center justify-center text-[10px] font-extrabold shrink-0 mt-0.5">
                                                    {i + 1}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="font-semibold text-[12.5px] text-[#0E254B] leading-snug">{doc.label}</div>
                                                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{doc.detail}</div>
                                                </div>
                                                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mt-0.5">{doc.note}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="lg:col-span-2 space-y-4">
                                <div className="rounded-2xl bg-[#0E254B] text-white p-6">
                                    <div className="text-[10px] font-bold uppercase tracking-widest text-[#F4B400] mb-2">Final step at the office</div>
                                    <h3 className="font-extrabold text-[20px] leading-snug">Bring the printed form and ID picture</h3>
                                    <div className="mt-4 space-y-2.5 text-[13px] text-slate-300">
                                        <p className="flex items-start gap-2">
                                            <span className="text-[#F4B400]">•</span>
                                            NEAP Office, Municipal Hall, Santiago, Naujan, Oriental Mindoro
                                        </p>
                                        <p className="flex items-start gap-2">
                                            <span className="text-[#F4B400]">•</span>
                                            Office hours: {officeHours}
                                        </p>
                                        <p className="flex items-start gap-2">
                                            <span className="text-[#F4B400]">•</span>
                                            Hand in the accomplished form, signed affidavit and passport-size ID picture.
                                        </p>
                                        <p className="flex items-start gap-2">
                                            <span className="text-[#F4B400]">•</span>
                                            Bring the originals of your online submissions for verification.
                                        </p>
                                    </div>
                                    <button
                                        onClick={() => openModal('apply')}
                                        className="mt-5 w-full py-3 rounded-xl bg-[#F4B400] text-[#0E254B] font-extrabold text-[13.5px] hover:bg-[#E0A400] transition-all cursor-pointer"
                                    >
                                        Create an account to start →
                                    </button>
                                </div>

                                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                                    <div className="text-[11px] font-bold uppercase tracking-widest text-[#C92A2A] mb-2">Already a scholar?</div>
                                    <p className="text-[12.5px] text-slate-600 leading-relaxed">
                                        Submit a new complete application every semester through the portal. Your saved details
                                        pre-fill the form, and all requirements are submitted again for verification.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── FAQ ── */}
                <section id="faqs" className="py-20 bg-[#F4F6F9] border-b border-slate-200">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12">
                        <div className="grid grid-cols-1 lg:grid-cols-5 gap-12">

                            <div className="lg:col-span-2 space-y-5">
                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-slate-500 text-[10px] font-bold uppercase tracking-widest">
                                    Help &amp; Guidelines
                                </div>
                                <h2 className="font-extrabold text-[32px] sm:text-[38px] text-[#0E254B] tracking-tight leading-tight">
                                    Frequently asked questions
                                </h2>
                                <p className="text-slate-500 text-[15px] leading-relaxed">
                                    Clear answers about eligibility, requirements, submission, and release of benefits for AY {academicYear}.
                                </p>
                                <div className="rounded-2xl bg-[#FFF3C4] border border-[#F4B400]/70 p-4">
                                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#8a6400] mb-1">Reminder</div>
                                    <p className="text-[12.5px] text-slate-700 leading-relaxed">
                                        Most requirements are submitted <strong>online through your portal</strong>; the printed form,
                                        affidavit and ID picture are received <strong>in person</strong> at the NEAP Office. Keep your
                                        application reference number and monitor your portal for updates.
                                    </p>
                                </div>
                            </div>

                            <div className="lg:col-span-3 space-y-3">
                                {FAQS.map((f, i) => (
                                    <div key={f.q} className="bg-white rounded-2xl border border-slate-200">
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
                        <div className="rounded-3xl px-8 py-14 text-center" style={{ background: 'linear-gradient(135deg, #0E254B 0%, #1a3a6b 50%, #0E254B 100%)' }}>
                            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F4B400] text-[#0E254B] text-[11px] font-bold uppercase tracking-widest mb-5">
                                Deadline: {deadlineLabel}
                            </span>
                            <h2 className="font-extrabold text-[32px] sm:text-[42px] text-white leading-tight tracking-tight">
                                Ready to apply for AY {academicYear}?
                            </h2>
                            <p className="text-white/80 text-[15px] mt-3 mb-8 max-w-2xl mx-auto leading-relaxed">
                                Complete your application online in a few minutes, then bring your requirements to the NEAP Office.
                                You can follow every step of your application right here.
                            </p>
                            <div className="flex flex-wrap items-center justify-center gap-4">
                                <button
                                    onClick={() => openModal('apply')}
                                    className="px-8 py-3.5 rounded-xl bg-[#F4B400] text-[#0E254B] font-extrabold text-[15px] hover:bg-[#E0A400] transition-all cursor-pointer shadow-lg"
                                >
                                    Start Your Application →
                                </button>
                                <button
                                    onClick={() => openModal('signin')}
                                    className="px-8 py-3.5 rounded-xl border-2 border-white/60 text-white font-bold text-[15px] hover:bg-white/10 transition-all cursor-pointer"
                                >
                                    Sign In to Track Status
                                </button>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── FOOTER ── */}
                <footer className="bg-[#091A36] text-slate-300 border-t border-[#1a3260]">
                    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 lg:px-12 py-14">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">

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
                                    Official digital scholarship and student financial assistance portal of the
                                    Municipal Government of Naujan, Oriental Mindoro.
                                </p>
                                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#163a6e] border border-[#1f4d8f]">
                                    <span className="w-2 h-2 rounded-full bg-[#F4B400]" />
                                    <span className="text-[11px] font-semibold text-slate-300">Accepting applications • AY {academicYear}</span>
                                </div>
                            </div>

                            <div className="space-y-3">
                                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-4">Portal Links</div>
                                {[
                                    { label: 'About E-NEAP', href: '#about' },
                                    { label: 'Scholarship Benefits', href: '#benefits' },
                                    { label: 'How It Works', href: '#how-it-works' },
                                    { label: 'Requirements', href: '#requirements' },
                                    { label: 'FAQs & Guidelines', href: '#faqs' },
                                ].map((link) => (
                                    <a key={link.label} href={link.href} className="block text-[13.5px] text-slate-400 hover:text-white transition-colors">{link.label}</a>
                                ))}
                                <button type="button" onClick={() => openModal('signin')} className="block text-left text-[13.5px] text-slate-400 hover:text-white transition-colors">Staff &amp; Evaluator Login</button>
                            </div>

                            <div className="space-y-3">
                                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-4">NEAP Office</div>
                                <div className="text-[13.5px] text-slate-400 leading-relaxed">
                                    <p>Municipal Hall, Santiago, Naujan</p>
                                    <p>Oriental Mindoro, Philippines</p>
                                    <p className="mt-2">Office hours: {officeHours}</p>
                                    <p className="mt-2 text-[12px] text-slate-500 leading-relaxed">
                                        Online submissions are accepted anytime. Printed forms and ID pictures are received face-to-face during office hours — bring your originals for verification.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="mt-10 pt-6 border-t border-[#1a3260] flex flex-col sm:flex-row items-center justify-between gap-3">
                            <span className="text-[12px] text-slate-500">© 2026 Municipality of Naujan. All rights reserved.</span>
                            <span className="text-[12px] text-slate-500">Data Privacy Act (RA 10173) Compliant Civic Portal</span>
                        </div>
                    </div>
                </footer>

                {/* ── AUTH MODAL ── */}
                {modalOpen && (
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label={modalTab === 'apply' ? 'Student registration' : 'Sign in'}
                        onClick={closeModal}
                        className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#091A36]/70 p-3 backdrop-blur-sm sm:p-6"
                    >
                        <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[1020px]">
                            <LandingAuthShell
                                eyebrow={
                                    modalTab === 'apply'
                                        ? `AY ${academicYear} · Deadline: ${deadlineShort}`
                                        : `AY ${academicYear} · Applications open`
                                }
                                headline={
                                    modalTab === 'apply' ? (
                                        <>
                                            Start your
                                            <br />
                                            application <span className="text-[#F4B400]">today.</span>
                                        </>
                                    ) : (
                                        <>
                                            Your education.
                                            <br />
                                            <span className="text-[#F4B400]">Our commitment.</span>
                                        </>
                                    )
                                }
                                description={
                                    modalTab === 'apply'
                                        ? 'Create your E-NEAP account to complete the application online, submit most requirements through the portal, and bring the printed form to the NEAP Office.'
                                        : 'Sign in to track your application, review the requirements recorded at the NEAP Office, and stay updated on your educational assistance.'
                                }
                                points={
                                    modalTab === 'apply'
                                        ? [
                                              'Accomplished Application Form',
                                              'Certificate of Enrollment',
                                              'Certificate of Residency',
                                              'Latest Transcript of Records / Grades',
                                          ]
                                        : []
                                }
                                stats={
                                    modalTab === 'apply'
                                        ? []
                                        : [
                                              { value: peso(college), label: 'College / sem' },
                                              { value: '10', label: 'Requirements' },
                                          ]
                                }
                                badge={modalTab === 'apply' ? 'Student registration' : 'Secure sign-in'}
                                title={modalTab === 'apply' ? 'Create your account' : 'Welcome back'}
                                subtitle={
                                    modalTab === 'apply'
                                        ? 'Use your real details — your Student ID / LRN is matched against NEAP records.'
                                        : 'Enter your account details to continue to your portal.'
                                }
                                tabs={
                                    <div className="flex items-center gap-2">
                                        <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-bold">
                                            {['signin', 'apply'].map((t) => (
                                                <button
                                                    key={t}
                                                    type="button"
                                                    onClick={() => {
                                                        setModalTab(t);
                                                        setAuthError('');
                                                        setAuthNotice('');
                                                    }}
                                                    className={`rounded-lg py-2 transition-all ${
                                                        modalTab === t
                                                            ? 'bg-white text-[#0E254B] shadow'
                                                            : 'text-slate-600 hover:text-[#0E254B]'
                                                    }`}
                                                >
                                                    {t === 'apply' ? 'Apply Now' : 'Sign In'}
                                                </button>
                                            ))}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={closeModal}
                                            aria-label="Close"
                                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                                        >
                                            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                                            </svg>
                                        </button>
                                    </div>
                                }
                            >
                                {modalTab === 'signin' && (
                                    <form onSubmit={handleSignIn} className="space-y-4">
                                        <AuthAlert>{authError}</AuthAlert>
                                        <AuthNotice>{authNotice}</AuthNotice>

                                        <div>
                                            <label htmlFor="modal-signin-email" className={authLabelClass}>Email address</label>
                                            <div className="relative">
                                                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                                    <MailIcon />
                                                </span>
                                                <input
                                                    id="modal-signin-email"
                                                    name="email"
                                                    type="email"
                                                    required
                                                    placeholder="applicant@email.com"
                                                    autoComplete="email"
                                                    autoFocus
                                                    className={`${authFieldClass} pl-11`}
                                                />
                                            </div>
                                        </div>

                                        <div>
                                            <div className="mb-1.5 flex items-center justify-between gap-2">
                                                <label htmlFor="modal-signin-password" className={`${authLabelClass} mb-0`}>Password</label>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        closeModal();
                                                        navigate('/forgot-password');
                                                    }}
                                                    className="text-xs font-semibold text-[#C92A2A] hover:underline"
                                                >
                                                    Forgot password?
                                                </button>
                                            </div>
                                            <div className="relative">
                                                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                                    <LockIcon />
                                                </span>
                                                <input
                                                    id="modal-signin-password"
                                                    name="password"
                                                    type={showSigninPassword ? 'text' : 'password'}
                                                    required
                                                    placeholder="Enter your password"
                                                    autoComplete="current-password"
                                                    className={`${authFieldClass} pl-11 pr-12`}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setShowSigninPassword((v) => !v)}
                                                    aria-label={showSigninPassword ? 'Hide password' : 'Show password'}
                                                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                                                >
                                                    <EyeIcon open={showSigninPassword} />
                                                </button>
                                            </div>
                                        </div>

                                        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-600">
                                            <Checkbox name="remember" className="rounded" />
                                            Keep me signed in for 30 days
                                        </label>

                                        <button
                                            type="submit"
                                            disabled={busy}
                                            className="group flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A2A] px-4 py-3.5 text-sm font-bold text-white shadow-[0_12px_28px_-12px_rgba(201,42,42,0.75)] transition hover:bg-[#AD2121] disabled:cursor-not-allowed disabled:opacity-70"
                                        >
                                            {busy && <Spinner className="h-4 w-4" />}
                                            {busy ? 'Signing in…' : 'Sign in to portal'}
                                            {!busy && (
                                                <svg className="h-4 w-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                                </svg>
                                            )}
                                        </button>

                                        <p className="text-center text-sm text-slate-500">
                                            New applicant?{' '}
                                            <button type="button" onClick={() => { setModalTab('apply'); setAuthError(''); setAuthNotice(''); }} className="font-bold text-[#C92A2A] hover:underline">
                                                Create an account
                                            </button>
                                        </p>
                                    </form>
                                )}

                                {modalTab === 'apply' && (
                                    <form onSubmit={handleRegister} className="space-y-4">
                                        <AuthAlert>{authError}</AuthAlert>
                                        <AuthNotice>{authNotice}</AuthNotice>

                                        <div>
                                            <label htmlFor="modal-name" className={authLabelClass}>Full name</label>
                                            <input
                                                id="modal-name"
                                                name="name"
                                                type="text"
                                                required
                                                placeholder="Juan Dela Cruz"
                                                autoComplete="name"
                                                className={authFieldClass}
                                            />
                                        </div>

                                        <div>
                                            <label htmlFor="modal-lrn" className={authLabelClass}>Student ID / LRN</label>
                                            <div className="relative">
                                                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                                    <IdCardIcon />
                                                </span>
                                                <input
                                                    id="modal-lrn"
                                                    name="student_id_no"
                                                    type="text"
                                                    required
                                                    placeholder="136401230001"
                                                    maxLength={20}
                                                    spellCheck={false}
                                                    autoComplete="off"
                                                    onChange={(e) => {
                                                        e.target.value = e.target.value.toUpperCase();
                                                    }}
                                                    className={`${authFieldClass} pl-11 font-mono tracking-wide`}
                                                />
                                            </div>
                                            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                                                Your 12-digit DepEd LRN or school-issued student number.
                                            </p>
                                        </div>

                                        <div>
                                            <label htmlFor="modal-email" className={authLabelClass}>Email address</label>
                                            <div className="relative">
                                                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                                    <MailIcon />
                                                </span>
                                                <input
                                                    id="modal-email"
                                                    name="email"
                                                    type="email"
                                                    required
                                                    placeholder="applicant@email.com"
                                                    autoComplete="email"
                                                    className={`${authFieldClass} pl-11`}
                                                />
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                            <div>
                                                <label htmlFor="modal-password" className={authLabelClass}>Password</label>
                                                <div className="relative">
                                                    <input
                                                        id="modal-password"
                                                        name="password"
                                                        type={showApplyPassword ? 'text' : 'password'}
                                                        required
                                                        placeholder="Min. 8 characters"
                                                        autoComplete="new-password"
                                                        value={applyPassword}
                                                        onChange={(e) => setApplyPassword(e.target.value)}
                                                        className={`${authFieldClass} pr-11`}
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowApplyPassword((v) => !v)}
                                                        aria-label={showApplyPassword ? 'Hide password' : 'Show password'}
                                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                                                    >
                                                        <EyeIcon open={showApplyPassword} />
                                                    </button>
                                                </div>
                                            </div>
                                            <div>
                                                <label htmlFor="modal-password-confirmation" className={authLabelClass}>Confirm password</label>
                                                <div className="relative">
                                                    <input
                                                        id="modal-password-confirmation"
                                                        name="password_confirmation"
                                                        type={showApplyConfirm ? 'text' : 'password'}
                                                        required
                                                        placeholder="Repeat password"
                                                        autoComplete="new-password"
                                                        className={`${authFieldClass} pr-11`}
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowApplyConfirm((v) => !v)}
                                                        aria-label={showApplyConfirm ? 'Hide password' : 'Show password'}
                                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                                                    >
                                                        <EyeIcon open={showApplyConfirm} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        <StrengthMeter password={applyPassword} />

                                        <p className="text-[11px] leading-relaxed text-slate-400">
                                            By registering, you agree to the E-NEAP Terms of Service and consent to the collection of your data under the Data Privacy Act (RA 10173).
                                        </p>

                                        <button
                                            type="submit"
                                            disabled={busy}
                                            className="group flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A2A] px-4 py-3.5 text-sm font-bold text-white shadow-[0_12px_28px_-12px_rgba(201,42,42,0.75)] transition hover:bg-[#AD2121] disabled:cursor-not-allowed disabled:opacity-70"
                                        >
                                            {busy && <Spinner className="h-4 w-4" />}
                                            {busy ? 'Creating account…' : 'Create account & apply'}
                                            {!busy && (
                                                <svg className="h-4 w-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                                </svg>
                                            )}
                                        </button>

                                        <p className="text-center text-sm text-slate-500">
                                            Already have an account?{' '}
                                            <button type="button" onClick={() => { setModalTab('signin'); setAuthError(''); setAuthNotice(''); }} className="font-bold text-[#C92A2A] hover:underline">
                                                Sign in
                                            </button>
                                        </p>
                                    </form>
                                )}
                            </LandingAuthShell>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}
