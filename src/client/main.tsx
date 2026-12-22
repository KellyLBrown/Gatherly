import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ArrowLeft from 'lucide-react/icons/arrow-left';
import ArrowRight from 'lucide-react/icons/arrow-right';
import ArrowUpRight from 'lucide-react/icons/arrow-up-right';
import Bell from 'lucide-react/icons/bell';
import CalendarDays from 'lucide-react/icons/calendar-days';
import CalendarPlus from 'lucide-react/icons/calendar-plus';
import Check from 'lucide-react/icons/check';
import CheckCircle2 from 'lucide-react/icons/check-circle-2';
import ChevronRight from 'lucide-react/icons/chevron-right';
import Clock from 'lucide-react/icons/clock';
import Compass from 'lucide-react/icons/compass';
import Copy from 'lucide-react/icons/copy';
import ExternalLink from 'lucide-react/icons/external-link';
import House from 'lucide-react/icons/house';
import Link2 from 'lucide-react/icons/link-2';
import LoaderCircle from 'lucide-react/icons/loader-circle';
import LogOut from 'lucide-react/icons/log-out';
import Mail from 'lucide-react/icons/mail';
import MapPin from 'lucide-react/icons/map-pin';
import Menu from 'lucide-react/icons/menu';
import MessageCircle from 'lucide-react/icons/message-circle';
import MoreHorizontal from 'lucide-react/icons/more-horizontal';
import Plus from 'lucide-react/icons/plus';
import Send from 'lucide-react/icons/send';
import Settings2 from 'lucide-react/icons/settings-2';
import Sparkles from 'lucide-react/icons/sparkles';
import Users from 'lucide-react/icons/users';
import Wallet from 'lucide-react/icons/wallet';
import X from 'lucide-react/icons/x';
import PartyPopper from 'lucide-react/icons/party-popper';
import Search from 'lucide-react/icons/search';
import ShieldCheck from 'lucide-react/icons/shield-check';
import Utensils from 'lucide-react/icons/utensils';
import Trees from 'lucide-react/icons/trees';
import Vote from 'lucide-react/icons/vote';
import Trash2 from 'lucide-react/icons/trash-2';
import type {
  Brief,
  BoardPost,
  EventDetail,
  EventSummary,
  GuestView,
  Option,
  User,
} from '../shared';
import {
  canResearchBrief,
  countsOf,
  displayDate,
  expectedGuestResponses,
  firstName,
  missingBriefFields,
  money,
  statusLabel,
  timezones,
  unknownPriceNote,
  venueDescription,
  venuePriceKind,
} from '../shared';
import { api, errorText, eventApi } from './api';
import './styles.css';

type Config = { local: boolean; turnstileSiteKey: string };
type Navigate = (path: string) => void;
const defaultConfig = { local: false, turnstileSiteKey: '' };
const Logo = ({ light = false }: { light?: boolean }) => (
  <span className={`brand ${light ? 'brand-light' : ''}`}>
    <span className="brand-mark">G</span>
    <span>
      gatherly<span className="brand-dot">.</span>
    </span>
  </span>
);
const Loading = ({ text = 'Loading…' }: { text?: string }) => (
  <div className="loading">
    <LoaderCircle className="spin" size={22} />
    {text}
  </div>
);
const ErrorBox = ({ error }: { error: string }) =>
  error ? (
    <div className="error-box" role="alert">
      {error}
    </div>
  ) : null;
const Status = ({ status }: { status: EventSummary['status'] }) => (
  <span className={`status status-${status}`}>
    <span />
    {statusLabel[status]}
  </span>
);
const Button = ({
  children,
  onClick,
  disabled,
  kind = 'primary',
  type = 'button',
  className = '',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  kind?: 'primary' | 'secondary' | 'text' | 'danger';
  type?: 'button' | 'submit';
  className?: string;
}) => (
  <button
    type={type}
    className={`button ${kind} ${className}`}
    onClick={onClick}
    disabled={disabled}
  >
    {children}
  </button>
);
const Empty = ({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}) => (
  <div className="empty">
    <span className="empty-icon">{icon}</span>
    <h3>{title}</h3>
    <p>{subtitle}</p>
    {children}
  </div>
);
const Avatar = ({ name, size = '' }: { name: string; size?: string }) => (
  <span className={`avatar ${size}`}>
    {name
      .trim()
      .split(/[\s@._-]+/)
      .slice(0, 2)
      .map((n) => n[0]?.toUpperCase())
      .join('') || 'G'}
  </span>
);

function Landing({
  config,
  nav,
  demo,
}: {
  config: Config;
  nav: Navigate;
  demo: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="landing">
      <header className="landing-nav">
        <Logo />
        <div className="landing-nav-links">
          <a href="#how-it-works">How it works</a>
          <Button kind="text" onClick={() => nav('/login')}>
            Sign in
          </Button>
          <Button onClick={() => nav('/login')}>
            Get started <ArrowRight size={16} />
          </Button>
        </div>
      </header>
      <main>
        <section className="landing-hero">
          <div className="landing-intro">
            <div className="kicker">
              <span className="kicker-dot" /> YOUR PERSONAL EVENT PLANNER
            </div>
            <h1>
              Good times.
              <br />
              <em>Less to plan.</em>
            </h1>
            <p>
              From the first idea to the last RSVP, Gatherly helps you bring people together. Tell
              us what you're dreaming up and we’ll help make it happen.
            </p>
            <div className="landing-actions">
              <Button onClick={() => nav('/login')}>
                Plan an event <ArrowRight size={18} />
              </Button>
              {config.local && (
                <Button
                  kind="secondary"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await demo();
                    } catch (e) {
                      setError(errorText(e));
                      setBusy(false);
                    }
                  }}
                >
                  {busy ? 'Opening…' : 'Try local preview'}
                </Button>
              )}
            </div>
            <ErrorBox error={error} />
            <div className="landing-trust">
              <CheckCircle2 size={16} /> Plan, invite, and coordinate in one place
            </div>
          </div>
          <div className="hero-visual">
            <div className="hero-orbit orbit-one" />
            <div className="hero-orbit orbit-two" />
            <div className="hero-top">
              <span>
                <Sparkles size={16} /> A little planning magic
              </span>
            </div>
            <div className="hero-chat">
              <div className="hero-chat-head">
                <span className="planner-avatar">
                  <Sparkles size={19} />
                </span>
                <div>
                  <b>Gatherly planner</b>
                  <small>Here to help</small>
                </div>
                <span className="online-dot" />
              </div>
              <p>Let's get together! What kind of event are you thinking of?</p>
              <div className="hero-bubble">
                A team evening in Chicago! Something fun for 12 people.
              </div>
              <div className="hero-option">
                <span className="hero-option-icon">
                  <Utensils size={23} />
                </span>
                <div>
                  <b>Something to remember</b>
                  <small>Activities, food & good company</small>
                </div>
                <ArrowUpRight size={19} />
              </div>
            </div>
            <div className="hero-floating">
              <div className="avatar-stack">
                <Avatar name="Mia" />
                <Avatar name="Jo" />
                <Avatar name="Alex" />
              </div>
              <div>
                <b>Everyone's invited</b>
                <small>8 of 12 have RSVP'd</small>
              </div>
              <CheckCircle2 size={24} />
            </div>
          </div>
        </section>
        <section id="how-it-works" className="landing-features">
          <div>
            <span className="eyebrow">HOW IT WORKS</span>
            <h2>From idea to invitation.</h2>
          </div>
          <div className="feature-grid">
            {[
              [
                Sparkles,
                'Find the perfect thing',
                'Chat with your planner to discover activities that fit your group and budget.',
              ],
              [
                Users,
                'Get everyone on board',
                'Send invitations, collect RSVPs and let guests vote for their favorites.',
              ],
              [
                MessageCircle,
                'Keep it all together',
                'Share details, coordinate the day and let Gatherly handle the nudges.',
              ],
            ].map(([Icon, title, desc]) => {
              const Feature = Icon as typeof Sparkles;
              return (
                <div className="feature" key={String(title)}>
                  <div className="feature-icon">
                    <Feature size={23} />
                  </div>
                  <h3>{String(title)}</h3>
                  <p>{String(desc)}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <Logo />
        <span>Made for meaningful moments.</span>
      </footer>
    </div>
  );
}

function Auth({
  config,
  onAuth,
  nav,
  guest = false,
}: {
  config: Config;
  onAuth: (user: User) => void;
  nav: Navigate;
  guest?: boolean;
}) {
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [captcha, setCaptcha] = useState('');
  const captchaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (config.local || !config.turnstileSiteKey || challenge) return;
    const windowWithTurnstile = window as typeof window & {
      turnstile?: {
        render: (node: HTMLElement, options: Record<string, unknown>) => string;
        remove: (id: string) => void;
      };
    };
    let widget: string | undefined;
    let cancelled = false;
    const mount = () => {
      if (!cancelled && captchaRef.current && windowWithTurnstile.turnstile)
        widget = windowWithTurnstile.turnstile.render(captchaRef.current, {
          sitekey: config.turnstileSiteKey,
          callback: setCaptcha,
          'expired-callback': () => setCaptcha(''),
          'error-callback': () => setCaptcha(''),
        });
    };
    if (windowWithTurnstile.turnstile) mount();
    else {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onload = mount;
      document.head.appendChild(script);
    }
    return () => {
      cancelled = true;
      if (widget) windowWithTurnstile.turnstile?.remove(widget);
    };
  }, [config.local, config.turnstileSiteKey, challenge]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!challenge) {
        const res = await api<{ challenge: string; previewCode?: string }>('/auth/request', {
          email,
          turnstile: captcha,
        });
        setChallenge(res.challenge);
        setPreviewCode(res.previewCode || '');
      } else {
        const res = await api<{ user: User }>('/auth/verify', { challenge, code });
        onAuth(res.user);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <div className="auth-visual">
        <Logo light />
        <div>
          <span className="eyebrow">LET'S MAKE PLANS</span>
          <h1>
            Great moments
            <br />
            start with <em>us.</em>
          </h1>
          <p>Bring the people you love together, with a little less to worry about.</p>
        </div>
        <span className="auth-visual-footer">Gatherly · Plan something good.</span>
      </div>
      <main className="auth-content">
        <button className="back-link" onClick={() => nav('/')}>
          <ArrowLeft size={17} /> Back to Gatherly
        </button>
        <div className="auth-form-wrap">
          <span className="feature-icon">
            <Mail size={23} />
          </span>
          <h2>
            {challenge ? 'Check your email' : guest ? 'You’re invited!' : 'Welcome to Gatherly'}
          </h2>
          <p>
            {challenge
              ? `Enter the six-digit code we sent to ${email}.`
              : guest
                ? 'Verify your email to join the event, RSVP and participate.'
                : 'Enter your email to sign in or create your account.'}
          </p>
          <form onSubmit={submit} className="form-stack">
            {challenge ? (
              <>
                <label>
                  Verification code
                  <input
                    type="text"
                    inputMode="numeric"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    autoFocus
                    autoComplete="one-time-code"
                    placeholder="000000"
                    required
                    minLength={6}
                  />
                </label>
                {previewCode && (
                  <div className="preview-code">
                    <b>Local preview code</b>
                    <span>{previewCode}</span>
                    <button type="button" onClick={() => setCode(previewCode)}>
                      Use code
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <label>
                  Email address
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="you@example.com"
                    autoComplete="email"
                    autoFocus
                  />
                </label>
                <div ref={captchaRef} />
              </>
            )}
            <ErrorBox error={error} />
            <Button type="submit" disabled={busy || (!challenge && !config.local && !captcha)}>
              {busy ? (
                <LoaderCircle className="spin" size={18} />
              ) : challenge ? (
                'Verify email'
              ) : (
                'Continue with email'
              )}
              <ArrowRight size={17} />
            </Button>
          </form>
          {challenge && (
            <button
              className="text-link"
              onClick={() => {
                setChallenge('');
                setCode('');
                setError('');
                setCaptcha('');
              }}
            >
              Use a different email or resend code
            </button>
          )}
          <p className="auth-footnote">
            <ShieldCheck size={15} /> Your email keeps your event private and secure.
          </p>
        </div>
      </main>
    </div>
  );
}

function Shell({
  user,
  config,
  nav,
  active,
  children,
  logout,
}: {
  user: User;
  config: Config;
  nav: Navigate;
  active: string;
  children: React.ReactNode;
  logout: () => void;
}) {
  const [mobile, setMobile] = useState(false);
  return (
    <div className="app-shell">
      <aside className={`side-nav ${mobile ? 'mobile-open' : ''}`}>
        <div className="side-brand">
          <button
            className="plain"
            onClick={() => {
              nav('/dashboard');
              setMobile(false);
            }}
          >
            <Logo />
          </button>
          <button className="mobile-close icon-button" onClick={() => setMobile(false)}>
            <X size={22} />
          </button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          {[
            { path: '/dashboard', label: 'Overview', Icon: House },
            { path: '/events', label: 'My events', Icon: CalendarDays },
          ].map(({ path, label, Icon }) => (
            <button
              key={path}
              onClick={() => {
                nav(path);
                setMobile(false);
              }}
              className={`nav-item ${active === path ? 'nav-active' : ''}`}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </nav>
        <div className="side-bottom">
          {config.local && (
            <div className="preview-label">
              <span /> Local preview
            </div>
          )}
          <div className="profile">
            <Avatar name={user.email} />
            <div>
              <strong>{firstName(user.email)}</strong>
              <small>{user.email}</small>
            </div>
            <button className="icon-button" title="Sign out" aria-label="Sign out" onClick={logout}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="nav-overlay"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="shell-content">
        <header className="mobile-header">
          <button className="icon-button" onClick={() => setMobile(true)}>
            <Menu size={23} />
          </button>
          <Logo />
          <Avatar name={user.email} />
        </header>
        {children}
      </div>
    </div>
  );
}

function EventCard({ event, nav }: { event: EventSummary; nav: Navigate }) {
  const count = event.counts.yes + event.counts.no;
  const total = Math.max(event.headcount || 0, count + event.counts.pending);
  const icon = /team|work|corporate/i.test(event.occasion) ? (
    <Users size={26} />
  ) : /birthday|party|celebr/i.test(event.occasion) ? (
    <PartyPopper size={27} />
  ) : (
    <CalendarDays size={26} />
  );
  return (
    <button className="event-card" onClick={() => nav(`/events/${event.id}`)}>
      <div className={`event-card-top ${event.status === 'draft' ? 'card-mint' : 'card-peach'}`}>
        <span className="event-art">{icon}</span>
        <Status status={event.status} />
        <ArrowUpRight size={19} className="event-arrow" />
      </div>
      <div className="event-card-body">
        <h3>{event.title}</h3>
        <p>
          <MapPin size={15} />
          {event.location || 'Location to be decided'}
        </p>
        <p>
          <CalendarDays size={15} />
          {displayDate(event.date)}
        </p>
        <div className="event-card-footer">
          <span>
            <Users size={16} />
            {total ? `${count}/${total} responses` : 'Guests to be decided'}
          </span>
          <ChevronRight size={17} />
        </div>
      </div>
    </button>
  );
}
function Dashboard({
  user,
  config,
  nav,
  all = false,
}: {
  user: User;
  config: Config;
  nav: Navigate;
  all?: boolean;
}) {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  useEffect(() => {
    api<EventSummary[]>('/events')
      .then(setEvents)
      .catch((e) => setErr(errorText(e)))
      .finally(() => setLoading(false));
  }, []);
  async function create() {
    setBusy(true);
    setErr('');
    try {
      const event = await api<{ id: string }>('/events', {});
      nav(`/events/${event.id}`);
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  }
  const visible = events.filter(
    (event) =>
      (filter === 'all' || event.status === filter) &&
      `${event.title} ${event.location}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <main className="dashboard page">
      <header className="page-header">
        <div>
          <div className="breadcrumb">
            Workspace <ChevronRight size={14} /> {all ? 'My events' : 'Overview'}
          </div>
          <h1>{all ? 'My events' : `Good to see you, ${firstName(user.email)}.`}</h1>
          <p>
            {all
              ? 'All the moments you’re bringing together.'
              : 'What are we bringing people together for today?'}
          </p>
        </div>
        <Button disabled={busy} onClick={create}>
          {busy ? <LoaderCircle className="spin" size={18} /> : <Plus size={19} />} New event
        </Button>
      </header>
      <ErrorBox error={err} />
      {!all && (
        <>
          <section className="dashboard-hero">
            <div className="dashboard-hero-copy">
              <span className="dashboard-kicker">
                <Sparkles size={15} /> YOUR AI EVENT PLANNER
              </span>
              <h2>
                Let's make
                <br />
                <em>something happen.</em>
              </h2>
              <p>
                Tell Gatherly what you have in mind. We’ll help you find ideas, invite your people
                and handle the follow-ups.
              </p>
              <Button onClick={create} disabled={busy}>
                Start planning <ArrowRight size={18} />
              </Button>
            </div>
            <div className="dashboard-hero-decoration">
              <div className="decor-orbit decor-one" />
              <div className="decor-orbit decor-two" />
              <div className="decor-card decor-card-one">
                <span className="decor-icon">
                  <Sparkles size={25} />
                </span>
                <div>
                  <b>Find the perfect plan</b>
                  <small>Thoughtful ideas for your group</small>
                </div>
              </div>
              <div className="decor-card decor-card-two">
                <span className="decor-icon peach">
                  <CheckCircle2 size={25} />
                </span>
                <div>
                  <b>Everyone accounted for</b>
                  <small>RSVPs and reminders</small>
                </div>
              </div>
              <div className="decor-sparkle">✳</div>
            </div>
          </section>
          <div className="stats-row">
            <div className="stat">
              <span className="stat-icon">
                <CalendarDays size={20} />
              </span>
              <div>
                <strong>{events.filter((e) => e.status !== 'cancelled').length}</strong>
                <small>Total events</small>
              </div>
            </div>
            <div className="stat">
              <span className="stat-icon gold">
                <Sparkles size={20} />
              </span>
              <div>
                <strong>{events.filter((e) => e.status === 'draft').length}</strong>
                <small>Being planned</small>
              </div>
            </div>
            <div className="stat">
              <span className="stat-icon rose">
                <Users size={20} />
              </span>
              <div>
                <strong>{events.filter((e) => e.status === 'collecting').length}</strong>
                <small>Awaiting responses</small>
              </div>
            </div>
            <div className="stat">
              <span className="stat-icon">
                <CheckCircle2 size={20} />
              </span>
              <div>
                <strong>{events.filter((e) => e.status === 'finalized').length}</strong>
                <small>Finalized</small>
              </div>
            </div>
          </div>
        </>
      )}
      <section className="dashboard-events">
        <div className="section-heading">
          <div>
            <h2>{all ? 'Your events' : 'Recent events'}</h2>
            <p>
              {events.length
                ? 'Pick up right where you left off.'
                : 'Your plans will appear here as you create them.'}
            </p>
          </div>
          {!all && events.length > 0 && (
            <Button kind="text" onClick={() => nav('/events')}>
              View all <ArrowRight size={17} />
            </Button>
          )}
        </div>
        {all && (
          <div className="filter-bar">
            <label className="search-input">
              <Search size={17} />
              <input
                placeholder="Search events"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="draft">Planning</option>
              <option value="collecting">Awaiting RSVPs</option>
              <option value="decision">Decision needed</option>
              <option value="finalized">Finalized</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        )}
        {loading ? (
          <Loading />
        ) : visible.length ? (
          <div className="event-grid">
            {(all ? visible : visible.slice(0, 6)).map((e) => (
              <EventCard key={e.id} event={e} nav={nav} />
            ))}
          </div>
        ) : (
          <div className="panel">
            <Empty
              icon={<CalendarPlus size={30} />}
              title={events.length ? 'No matching events' : 'Your first great get-together awaits'}
              subtitle={
                events.length
                  ? 'Try another search or status.'
                  : 'Start a conversation with your planner and turn an idea into an event.'
              }
            >
              {!events.length && (
                <Button kind="secondary" onClick={create} disabled={busy}>
                  <Plus size={17} /> Create an event
                </Button>
              )}
            </Empty>
          </div>
        )}
      </section>
      {config.local && (
        <p className="local-note">
          <ShieldCheck size={14} /> Local preview uses simulated research and email delivery.
        </p>
      )}
    </main>
  );
}

function OptionCard({
  option,
  chosen,
  onSelect,
  headcount,
  votes,
  onConfirm,
}: {
  option: Option;
  chosen?: boolean;
  onSelect?: () => void;
  headcount?: number | null;
  votes?: number;
  onConfirm?: () => void;
}) {
  const Icon = /food|drink|dinner|restaurant/i.test(option.category)
    ? Utensils
    : /outdoor|park/i.test(option.category)
      ? Trees
      : Compass;
  const priceNote = option.price === null && !option.preview ? unknownPriceNote : option.priceNote;
  const priceKind = venuePriceKind(option);
  return (
    <article className={`option-card ${chosen ? 'option-chosen' : ''}`}>
      <div className="option-title-row">
        <div className="option-icon">
          <Icon size={23} />
        </div>
        <div>
          <div className="option-category">
            {option.category || 'Activity'} {option.preview && <span>· Preview idea</span>}
          </div>
          <h3>{option.name}</h3>
        </div>
        {onSelect && (
          <button
            className={`option-check ${chosen ? 'checked' : ''}`}
            onClick={onSelect}
            aria-label={`${chosen ? 'Remove' : 'Select'} ${option.name}`}
            aria-pressed={chosen}
          >
            {chosen && <Check size={18} />}
          </button>
        )}
      </div>
      <p>{venueDescription(option)}</p>
      <div className="option-info">
        <span>
          <MapPin size={16} />
          {option.address || 'Address needs confirmation'}
        </span>
        {option.hours && (
          <span>
            <Clock size={16} />
            {option.hours}
          </span>
        )}
        <span>
          <Wallet size={16} />
          {option.price === null
            ? 'Price requires confirmation'
            : `${money(option.price)} / person${headcount ? ` · ${money(option.price * headcount)} group` : ''}`}
          <small>
            {priceKind === 'published'
              ? 'Published price'
              : priceKind === 'estimate'
                ? 'Estimate'
                : 'Contact venue'}
          </small>
        </span>
        {option.phone && (
          <span>
            <Mail size={16} />
            {option.phone}
          </span>
        )}
      </div>
      {priceNote && <p className="option-note">{priceNote}</p>}
      {option.reservation && (
        <p className="option-note">
          <b>Reservation:</b> {option.reservation}
        </p>
      )}
      {option.sources.length > 0 && (
        <div className="option-sources">
          {option.sources.map((source) => (
            <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
              <ExternalLink size={13} />
              {source.title}
            </a>
          ))}
        </div>
      )}
      {option.website && !option.sources.some((source) => source.url === option.website) && (
        <a className="text-link" href={option.website} target="_blank" rel="noreferrer">
          Venue information <ArrowUpRight size={14} />
        </a>
      )}
      {votes !== undefined && (
        <div className="vote-row">
          <span>
            <Vote size={17} /> {votes} {votes === 1 ? 'vote' : 'votes'}
          </span>
          {onConfirm && <Button onClick={onConfirm}>Confirm choice</Button>}
        </div>
      )}
    </article>
  );
}

function BriefEditor({
  form,
  change,
  dirty,
  save,
  reset,
  disabled,
}: {
  form: Brief;
  change: <K extends keyof Brief>(key: K, value: Brief[K]) => void;
  dirty: boolean;
  save: () => Promise<void>;
  reset: () => void;
  disabled: boolean;
}) {
  const complete = 5 - missingBriefFields(form).length;
  return (
    <div className="brief-panel panel">
      <div className="panel-header">
        <div>
          <span className="eyebrow">
            <Settings2 size={14} /> EVENT BRIEF
          </span>
          <h3>The details</h3>
        </div>
        <span className="brief-count">{complete}/5</span>
      </div>
      <div className="progress">
        <span style={{ width: `${(complete / 5) * 100}%` }} />
      </div>
      <p className="microcopy">Edit any detail. Changes are saved before you chat or research.</p>
      <form
        className="form-stack brief-form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await save();
          } catch {}
        }}
      >
        <label>
          Event name
          <input
            disabled={disabled}
            value={form.title}
            onChange={(e) => change('title', e.target.value)}
            maxLength={100}
            required
          />
        </label>
        <label>
          Occasion
          <input
            disabled={disabled}
            value={form.occasion}
            onChange={(e) => change('occasion', e.target.value)}
            maxLength={120}
            placeholder="Team outing, birthday…"
          />
        </label>
        <label>
          Location
          <input
            disabled={disabled}
            value={form.location}
            onChange={(e) => change('location', e.target.value)}
            maxLength={200}
            placeholder="City, state or neighborhood"
          />
        </label>
        <div className="field-row date-time-row">
          <label>
            Date
            <input
              disabled={disabled}
              type="date"
              value={form.date}
              onChange={(e) => change('date', e.target.value)}
            />
          </label>
          <label>
            Time
            <input
              disabled={disabled}
              type="time"
              value={form.time}
              onChange={(e) => change('time', e.target.value)}
            />
          </label>
        </div>
        <label>
          Time zone
          <select
            disabled={disabled}
            value={form.timezone}
            onChange={(e) => {
              change('timezone', e.target.value);
              change('timezoneConfirmed', true);
            }}
          >
            {timezones.map((t) => (
              <option key={t} value={t}>
                {t.replaceAll('_', ' ').replace('America/', '').replace('Pacific/', '')}
              </option>
            ))}
          </select>
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            disabled={disabled}
            checked={form.timezoneConfirmed}
            onChange={(e) => change('timezoneConfirmed', e.target.checked)}
          />{' '}
          I’ve confirmed the event time zone
        </label>
        <div className="field-row">
          <label>
            Budget ($)
            <input
              disabled={disabled || form.budgetFlexible}
              type="number"
              min={0}
              max={1000000}
              step={0.01}
              value={form.budget ?? ''}
              onChange={(e) =>
                change('budget', e.target.value === '' ? null : Number(e.target.value))
              }
              placeholder="50"
            />
          </label>
          <label>
            Budget type
            <select
              disabled={disabled || form.budgetFlexible}
              value={form.budgetKind ?? ''}
              onChange={(e) =>
                change('budgetKind', (e.target.value || null) as Brief['budgetKind'])
              }
            >
              <option value="">Choose budget type</option>
              <option value="per-person">Per person</option>
              <option value="total">Total</option>
            </select>
          </label>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            disabled={disabled}
            checked={form.budgetFlexible}
            onChange={(e) => {
              change('budgetFlexible', e.target.checked);
              if (e.target.checked) {
                change('budget', null);
                change('budgetKind', null);
              }
            }}
          />{' '}
          Budget is flexible or undecided
        </label>
        <label>
          Expected participants
          <input
            disabled={disabled}
            type="number"
            min={1}
            max={200}
            value={form.headcount ?? ''}
            onChange={(e) =>
              change('headcount', e.target.value === '' ? null : Number(e.target.value))
            }
            placeholder="10"
          />
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            disabled={disabled}
            checked={form.organizerAttending}
            onChange={(e) => change('organizerAttending', e.target.checked)}
          />{' '}
          I’m attending and included in the participant count
        </label>
        <label>
          Vibe or activities
          <textarea
            disabled={disabled}
            rows={2}
            value={form.vibe}
            maxLength={500}
            onChange={(e) => change('vibe', e.target.value)}
            placeholder="Relaxed, fun, outdoors…"
          />
        </label>
        <label>
          Requirements
          <textarea
            disabled={disabled}
            rows={2}
            value={form.requirements}
            maxLength={1000}
            onChange={(e) => change('requirements', e.target.value)}
            placeholder="Accessibility, dietary needs…"
          />
        </label>
        <label>
          Private planning notes
          <textarea
            disabled={disabled}
            rows={2}
            value={form.planningNotes}
            maxLength={2000}
            onChange={(e) => change('planningNotes', e.target.value)}
            placeholder="Organizer-only notes"
          />
        </label>
        <label>
          Guest-facing description (visible to guests)
          <textarea
            disabled={disabled}
            rows={2}
            value={form.description}
            maxLength={2000}
            onChange={(e) => change('description', e.target.value)}
            placeholder="A little about the event"
          />
        </label>
        <Button kind="secondary" type="submit" disabled={!dirty || disabled}>
          <Check size={16} /> {dirty ? 'Save details' : 'Details saved'}
        </Button>
        {dirty && (
          <Button kind="text" type="button" disabled={disabled} onClick={reset}>
            Discard unsaved edits
          </Button>
        )}
      </form>
    </div>
  );
}

function Board({
  posts,
  user,
  disabled,
  submit,
  remove,
}: {
  posts: BoardPost[];
  user: User;
  disabled?: boolean;
  submit: (text: string, parentId: string | null) => Promise<void>;
  remove?: (id: string) => void;
}) {
  const [text, setText] = useState('');
  const [reply, setReply] = useState<BoardPost | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <section className="panel board">
      <div className="section-heading">
        <div>
          <h3>Message board</h3>
          <p>Questions, logistics, and good vibes.</p>
        </div>
        <MessageCircle size={23} />
      </div>
      {!posts.length && (
        <Empty
          icon={<MessageCircle size={26} />}
          title="Start the conversation"
          subtitle="Share a question or get everyone excited."
        />
      )}
      <div className="posts">
        {posts.map((post) => (
          <div key={post.id} className={`post ${post.parentId ? 'post-reply' : ''}`}>
            <Avatar name={post.author} />
            <div className="post-content">
              <div>
                <strong>
                  {post.author}
                  {post.authorId === user.id ? ' (you)' : ''}
                </strong>
                {post.organizer && <span className="host-label">Organizer</span>}
                <small>
                  {new Date(post.timestamp).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </small>
              </div>
              {post.parentId && (
                <small className="reply-label">
                  Replying to {posts.find((p) => p.id === post.parentId)?.author || 'a message'}
                </small>
              )}
              <p>{post.text}</p>
              {!disabled && (
                <button className="text-link" onClick={() => setReply(post)}>
                  Reply
                </button>
              )}
            </div>
            {remove && (
              <button
                className="icon-button"
                aria-label="Delete message"
                onClick={() => remove(post.id)}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      {!disabled && (
        <form
          className="board-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim()) return;
            setBusy(true);
            setError('');
            try {
              await submit(text, reply?.id || null);
              setText('');
              setReply(null);
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {reply && (
            <div className="reply-banner">
              Replying to {reply.author}
              <button className="icon-button" type="button" onClick={() => setReply(null)}>
                <X size={15} />
              </button>
            </div>
          )}
          <div className="composer">
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write something…"
              maxLength={1000}
            />
            <button
              className="send-button"
              type="submit"
              disabled={!text.trim() || busy}
              aria-label="Post message"
            >
              <Send size={19} />
            </button>
          </div>
          <ErrorBox error={error} />
        </form>
      )}
    </section>
  );
}

function PublishedDetails({
  event,
  busy,
  action,
}: {
  event: EventDetail;
  busy: boolean;
  action: (name: string, body: unknown) => Promise<EventDetail>;
}) {
  const { title, date, time, timezone, description } = event.brief;
  const current = { title, date, time, timezone, description };
  const [form, setForm] = useState(current);
  const [dirty, setDirty] = useState(false);
  const base = useRef(current);
  useEffect(() => {
    if (!dirty) {
      const latest = { title, date, time, timezone, description };
      base.current = latest;
      setForm(latest);
    }
  }, [title, date, time, timezone, description, dirty]);
  const change = (key: keyof typeof form, value: string) => {
    setDirty(true);
    setForm((old) => ({ ...old, [key]: value }));
  };
  return (
    <section className="panel brief-panel">
      <div className="panel-header">
        <div>
          <span className="eyebrow">
            <CalendarDays size={14} /> EVENT DETAILS
          </span>
          <h3>Keep guests up to date</h3>
        </div>
      </div>
      <p className="microcopy">Changes to published details are shared with guests.</p>
      <form
        className="form-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const changes = Object.fromEntries(
              Object.entries(form).filter(
                ([key, value]) => base.current[key as keyof typeof form] !== value,
              ),
            );
            await action('update-details', { changes, base: base.current });
            setDirty(false);
          } catch {}
        }}
      >
        <label>
          Event name
          <input
            value={form.title}
            maxLength={100}
            required
            onChange={(e) => change('title', e.target.value)}
          />
        </label>
        <label>
          Date
          <input type="date" value={form.date} onChange={(e) => change('date', e.target.value)} />
        </label>
        <label>
          Time
          <input type="time" value={form.time} onChange={(e) => change('time', e.target.value)} />
        </label>
        <label>
          Time zone
          <select value={form.timezone} onChange={(e) => change('timezone', e.target.value)}>
            {timezones.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <label>
          Guest-facing description
          <textarea
            rows={4}
            value={form.description}
            maxLength={2000}
            onChange={(e) => change('description', e.target.value)}
          />
        </label>
        <Button type="submit" disabled={busy || !dirty}>
          <Check size={16} /> Save and notify guests
        </Button>
        {dirty && (
          <Button kind="text" type="button" disabled={busy} onClick={() => setDirty(false)}>
            Discard unsaved edits
          </Button>
        )}
      </form>
    </section>
  );
}

function Planner({
  event,
  busy,
  action,
  onResearch,
  draftBrief,
  editBrief,
  briefDirty,
  resetBrief,
}: {
  event: EventDetail;
  busy: boolean;
  action: (name: string, body: unknown) => Promise<EventDetail>;
  onResearch: () => void;
  draftBrief: Brief;
  editBrief: <K extends keyof Brief>(key: K, value: Brief[K]) => void;
  briefDirty: boolean;
  resetBrief: () => void;
}) {
  const [text, setText] = useState('');
  const chatRetry = useRef<{ id: string; text: string } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [event.messages.length, busy]);
  const ready = missingBriefFields(draftBrief).length === 0;
  const canResearch = canResearchBrief(draftBrief);
  return (
    <div className="planner-layout">
      <section className="panel chat-panel">
        <div className="chat-header">
          <div className="planner-avatar">
            <Sparkles size={22} />
          </div>
          <div>
            <h3>Gatherly planner</h3>
            <small>
              <span className="online-dot" /> Ready to help
            </small>
          </div>
          <span className="private-label">
            <ShieldCheck size={15} /> Private to you
          </span>
        </div>
        <div className="chat-scroll">
          {event.messages.map((m) => (
            <div key={m.id} className={`chat-message ${m.role === 'user' ? 'chat-user' : ''}`}>
              {m.role === 'assistant' && (
                <span className="chat-avatar">
                  <Sparkles size={16} />
                </span>
              )}
              <div>
                <span className="chat-author">{m.role === 'assistant' ? 'Gatherly' : 'You'}</span>
                <div className="chat-bubble">{m.text}</div>
                {m.status === 'failed' && (
                  <small>Unable to process. You can retry this message.</small>
                )}
              </div>
            </div>
          ))}
          {busy && (
            <div className="chat-message">
              <span className="chat-avatar">
                <Sparkles size={16} />
              </span>
              <div className="chat-bubble typing">
                <span />
                <span />
                <span />
              </div>
            </div>
          )}
          <div ref={bottom} />
        </div>
        {event.status === 'draft' && event.messages.length === 1 && (
          <div className="quick-prompts">
            {['Birthday dinner', 'Team outing', 'A get-together with friends'].map((prompt) => (
              <button key={prompt} onClick={() => setText(prompt)}>
                {prompt}
              </button>
            ))}
          </div>
        )}
        {event.status === 'draft' && canResearch && (
          <div className="ready-banner">
            <span>
              <CheckCircle2 size={19} />{' '}
              {ready
                ? 'Your event brief is ready.'
                : 'Start researching with the details you have.'}
            </span>
            <Button kind="secondary" onClick={onResearch} disabled={busy}>
              <Search size={16} /> Research activities
            </Button>
          </div>
        )}
        <form
          className="chat-composer"
          onSubmit={async (e) => {
            e.preventDefault();
            const current = text.trim();
            if (!current || busy) return;
            const requestId =
              chatRetry.current?.text === current ? chatRetry.current.id : crypto.randomUUID();
            chatRetry.current = { id: requestId, text: current };
            setText('');
            try {
              await action('chat', { text: current, requestId });
              chatRetry.current = null;
            } catch {
              setText(current);
            }
          }}
        >
          <div className="composer">
            <textarea
              disabled={busy}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                event.status === 'draft'
                  ? 'Tell Gatherly what you have in mind…'
                  : 'Ask about responses, logistics or next steps…'
              }
              rows={2}
              maxLength={2000}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button
              className="send-button"
              type="submit"
              disabled={!text.trim() || busy}
              aria-label="Send message"
            >
              <ArrowRight size={21} />
            </button>
          </div>
          <small>
            Ask about your event’s venues, activities, budget, logistics, invitations or RSVPs.
          </small>
        </form>
      </section>
      {event.status === 'draft' ? (
        <BriefEditor
          form={draftBrief}
          change={editBrief}
          dirty={briefDirty}
          disabled={busy}
          save={() => action('brief', {}).then(() => undefined)}
          reset={resetBrief}
        />
      ) : (
        <PublishedDetails event={event} busy={busy} action={action} />
      )}
    </div>
  );
}

function copyValue(text: string) {
  return navigator.clipboard.writeText(text);
}
function GuestsPanel({
  event,
  action,
  busy,
  config,
}: {
  event: EventDetail;
  action: (name: string, body: unknown) => Promise<EventDetail>;
  busy: boolean;
  config: Config;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [deadline, setDeadline] = useState(() => {
    const d = new Date(Date.now() + 7 * 86400000);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  });
  const [expected, setExpected] = useState(
    expectedGuestResponses(event.brief, event.guests.length),
  );
  const [reminders, setReminders] = useState(true);
  const [copied, setCopied] = useState('');
  const [confirm, setConfirm] = useState(false);
  const c = countsOf(event.guests);
  const share = `${window.location.origin}/join/${event.id}/${event.shareToken}`;
  async function copy(value: string, key: string) {
    try {
      await copyValue(value);
      setCopied(key);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('Copy unavailable');
    }
  }
  return (
    <div className="guest-management">
      <div className="stats-row small-stats">
        <div className="stat">
          <span className="stat-icon">
            <Users size={19} />
          </span>
          <div>
            <strong>{event.guests.length}</strong>
            <small>Invited / joined</small>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon">
            <Check size={19} />
          </span>
          <div>
            <strong>{c.yes}</strong>
            <small>Attending</small>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon gold">
            <Clock size={19} />
          </span>
          <div>
            <strong>{c.pending}</strong>
            <small>Awaiting RSVP</small>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon rose">
            <Vote size={19} />
          </span>
          <div>
            <strong>{c.voted}</strong>
            <small>Voted</small>
          </div>
        </div>
      </div>
      <div className="guest-layout">
        <section className="panel guests-list">
          <div className="section-heading">
            <div>
              <h3>Guest list</h3>
              <p>Invite people and keep track of their responses.</p>
            </div>
            {event.status === 'collecting' && (
              <Button
                kind="secondary"
                disabled={busy}
                onClick={() => {
                  void action('remind', {}).catch(() => {});
                }}
              >
                <Bell size={15} /> Remind
              </Button>
            )}
          </div>
          {['draft', 'collecting'].includes(event.status) && (
            <form
              className="add-guest-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!name.trim() && !email.trim()) return;
                try {
                  await action('add-guests', { guests: [{ name, email }] });
                  setName('');
                  setEmail('');
                } catch {}
              }}
            >
              <input
                aria-label="Guest name"
                placeholder="Name (optional)"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <input
                aria-label="Guest email"
                type="email"
                placeholder="Email (optional)"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Button disabled={busy || (!name.trim() && !email.trim())} type="submit">
                <Plus size={17} /> Add
              </Button>
            </form>
          )}
          {event.guests.length === 0 ? (
            <Empty
              icon={<Users size={27} />}
              title="No guests yet"
              subtitle="Add names or email addresses, or share the group link after publishing."
            />
          ) : (
            <div className="guest-table">
              {event.guests.map((guest) => (
                <div key={guest.id} className="guest-row">
                  <Avatar name={guest.name || guest.email} />
                  <div className="guest-name">
                    <strong>{guest.name || guest.email}</strong>
                    <small>{guest.email || 'Share link only'}</small>
                  </div>
                  <span className={`rsvp-pill rsvp-${guest.rsvp}`}>
                    {guest.rsvp === 'yes'
                      ? 'Attending'
                      : guest.rsvp === 'no'
                        ? 'Declined'
                        : 'Pending'}
                  </span>
                  {event.voting && <span className="guest-votes">{guest.votes.length} votes</span>}
                  {event.status === 'draft' ? (
                    <button
                      className="icon-button"
                      disabled={busy}
                      aria-label={`Remove ${guest.name}`}
                      onClick={() =>
                        void action('remove-guest', { guestId: guest.id }).catch(() => {})
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  ) : (
                    <button
                      className="icon-button"
                      aria-label="Copy individual invitation"
                      title="Copy invitation"
                      onClick={() =>
                        copy(
                          `${window.location.origin}/join/${event.id}/${guest.inviteToken}`,
                          guest.id,
                        )
                      }
                    >
                      {copied === guest.id ? <Check size={17} /> : <Copy size={17} />}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="panel invitation-panel">
          <span className="feature-icon">
            <Link2 size={23} />
          </span>
          <h3>{event.status === 'draft' ? 'Ready to invite?' : 'Share your event'}</h3>
          {event.status === 'draft' ? (
            <>
              <p>
                Review your shortlist and choose when RSVPs close. Gatherly will invite guests with
                email addresses.
              </p>
              <form
                className="form-stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!confirm) {
                    setConfirm(true);
                    return;
                  }
                  try {
                    await action('publish', {
                      deadline: new Date(deadline).toISOString(),
                      targetResponses: expected,
                      reminders,
                    });
                    setConfirm(false);
                  } catch {
                    setConfirm(false);
                  }
                }}
              >
                <label>
                  RSVP deadline (your device time)
                  <input
                    type="datetime-local"
                    required
                    value={deadline}
                    onChange={(e) => {
                      setDeadline(e.target.value);
                      setConfirm(false);
                    }}
                  />
                </label>
                <label>
                  Expected guest responses (excluding yourself)
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={expected}
                    onChange={(e) => {
                      setExpected(Number(e.target.value));
                      setConfirm(false);
                    }}
                  />
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={reminders}
                    onChange={(e) => setReminders(e.target.checked)}
                  />{' '}
                  Send automatic reminders
                </label>
                <div className="info-box">
                  <b>
                    {event.selectedIds.length} selected{' '}
                    {event.selectedIds.length === 1 ? 'activity' : 'activities'}
                  </b>
                  <p>
                    {event.selectedIds.length > 1
                      ? 'An activity poll will be included. Guests can choose multiple acceptable options.'
                      : 'Choose an activity before publishing.'}
                  </p>
                </div>
                {confirm && (
                  <div className="info-box">
                    <b>Confirm invitations</b>
                    <p>
                      {config.local
                        ? 'This is a preview. Emails are simulated.'
                        : 'This will send invitations to guests with email addresses and open the RSVP page.'}
                    </p>
                  </div>
                )}
                <Button type="submit" disabled={busy || !event.selectedIds.length}>
                  {confirm ? 'Confirm and publish' : 'Review and publish'}
                  <ArrowRight size={17} />
                </Button>
              </form>
            </>
          ) : (
            <>
              <p>
                Anyone with the group link can verify their email and join while responses are open.
              </p>
              <div className="link-box">
                <input value={share} readOnly aria-label="Group invitation link" />
                <button
                  className="icon-button"
                  onClick={() => copy(share, 'share')}
                  aria-label="Copy group invitation"
                >
                  {copied === 'share' ? <Check size={19} /> : <Copy size={19} />}
                </button>
              </div>
              <Button kind="secondary" onClick={() => copy(share, 'share')}>
                <Link2 size={17} />
                {copied === 'share' ? 'Copied!' : 'Copy invitation link'}
              </Button>
              <div className="divider" />
              <small>RSVP deadline</small>
              <b>
                {new Date(event.deadline).toLocaleString('en-US', {
                  timeZone: event.brief.timezone,
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </b>
              <small>{event.brief.timezone.replaceAll('_', ' ')}</small>
              {event.status === 'collecting' && (
                <Button
                  kind="secondary"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Close RSVPs and voting now?'))
                      void action('close', {}).catch(() => {});
                  }}
                >
                  Close responses
                </Button>
              )}
            </>
          )}
          {config.local && event.emails.length > 0 && (
            <details className="email-preview">
              <summary>Local email outbox ({event.emails.length})</summary>
              {event.emails.map((m, i) => (
                <div key={i}>
                  <b>{m.subject}</b>
                  <small>
                    {m.to} · {m.status}
                  </small>
                </div>
              ))}
            </details>
          )}
        </section>
      </div>
    </div>
  );
}

function EventOverview({
  event,
  action,
  user,
  busy,
}: {
  event: EventDetail;
  action: (name: string, body: unknown) => Promise<EventDetail>;
  user: User;
  busy: boolean;
}) {
  const c = countsOf(event.guests);
  const final = event.options.find((o) => o.id === event.finalOptionId);
  const options = event.options.filter((o) => event.selectedIds.includes(o.id));
  return (
    <div className="overview-layout">
      <div className="overview-main">
        <section className="panel event-cover">
          <div className="event-cover-icon">
            <PartyPopper size={32} />
          </div>
          <Status status={event.status} />
          <h2>{event.brief.title}</h2>
          <p>{event.brief.description || event.brief.occasion || 'An event coming together.'}</p>
          <div className="event-facts">
            <span>
              <MapPin size={19} />
              {event.brief.location || 'Location TBD'}
            </span>
            <span>
              <CalendarDays size={19} />
              {displayDate(event.brief.date)}
              {event.brief.time ? ` · ${event.brief.time}` : ''}
            </span>
            <span>
              <Users size={19} />
              {c.yes} attending
            </span>
          </div>
        </section>
        {event.status === 'decision' && (
          <section className="panel results-panel">
            <div className="section-heading">
              <div>
                <h3>It's decision time!</h3>
                <p>Responses are closed. Review the votes and confirm the activity.</p>
              </div>
              <Vote size={23} />
            </div>
            <div className="option-stack">
              {[...options]
                .sort(
                  (a, b) =>
                    event.guests.filter((g) => g.votes.includes(b.id)).length -
                    event.guests.filter((g) => g.votes.includes(a.id)).length,
                )
                .map((o) => (
                  <OptionCard
                    key={o.id}
                    option={o}
                    votes={
                      event.guests.filter((g) => g.rsvp === 'yes' && g.votes.includes(o.id)).length
                    }
                    onConfirm={() => {
                      if (!busy && window.confirm(`Confirm ${o.name} as the final activity?`))
                        void action('finalize', { optionId: o.id }).catch(() => {});
                    }}
                  />
                ))}
            </div>
          </section>
        )}
        {final && (
          <section className="panel results-panel">
            <div className="section-heading">
              <div>
                <h3>{event.status === 'finalized' ? 'Final activity' : 'Selected activity'}</h3>
                <p>
                  {event.status === 'finalized'
                    ? 'The event details are ready.'
                    : 'Guests can see this activity when invited.'}
                </p>
              </div>
            </div>
            <OptionCard option={final} headcount={event.brief.headcount} />
            <label className="reservation-check">
              <input
                type="checkbox"
                checked={event.reservationDone}
                disabled={busy}
                onChange={(e) => {
                  void action('reservation', { done: e.target.checked }).catch(() => {});
                }}
              />{' '}
              Reservation confirmed or not required
            </label>
          </section>
        )}
        <Board
          posts={event.posts}
          user={user}
          disabled={event.status === 'cancelled'}
          submit={(text, parentId) => action('post', { text, parentId }).then(() => undefined)}
          remove={(id) => {
            if (window.confirm('Remove this message?'))
              void action('delete-post', { postId: id }).catch(() => {});
          }}
        />
      </div>
      <aside className="panel activity-panel">
        <div className="section-heading">
          <div>
            <h3>Updates</h3>
            <p>Gatherly keeps you in the loop.</p>
          </div>
          <Bell size={20} />
        </div>
        {event.notices.length ? (
          <>
            <button
              className="text-link"
              onClick={() => void action('read-notices', {}).catch(() => {})}
            >
              Mark all as read
            </button>
            <div className="notices">
              {event.notices.map((n) => (
                <div key={n.id} className={`notice ${n.read ? '' : 'unread'}`}>
                  <span className="notice-icon">
                    <Bell size={15} />
                  </span>
                  <div>
                    <b>{n.title}</b>
                    <p>{n.text}</p>
                    <small>
                      {new Date(n.timestamp).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <Empty
            icon={<Bell size={25} />}
            title="You're all caught up"
            subtitle="RSVPs, votes and reminders will show up here."
          />
        )}
      </aside>
    </div>
  );
}

function EventWorkspace({
  eventId,
  user,
  config,
  nav,
}: {
  eventId: string;
  user: User;
  config: Config;
  nav: Navigate;
}) {
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('planner');
  const [refinement, setRefinement] = useState('');
  const [researching, setResearching] = useState(false);
  const [briefEdits, setBriefEdits] = useState<Partial<Brief>>({});
  const baseEdits = useRef<Partial<Brief>>({});
  const refreshEpoch = useRef(0);
  const researchRetry = useRef<{ id: string; refinement: string } | null>(null);
  const [initial, setInitial] = useState(true);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    async function refresh() {
      const epoch = refreshEpoch.current;
      try {
        const data = await eventApi<EventDetail>(eventId);
        if (active && !pending.current && epoch === refreshEpoch.current) {
          setEvent(data);
          if (initial && data.status !== 'draft') setTab('overview');
          setInitial(false);
        }
      } catch (e) {
        if (active && epoch === refreshEpoch.current && !pending.current) setError(errorText(e));
      }
    }
    void refresh();
    const interval = setInterval(refresh, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [eventId, initial]);
  const briefDirty = Object.keys(briefEdits).length > 0;
  const draftBrief = event ? { ...event.brief, ...briefEdits } : null;
  function editBrief<K extends keyof Brief>(key: K, value: Brief[K]) {
    if (!event) return;
    setBriefEdits((old) => {
      const next = { ...old };
      if (value === event.brief[key]) {
        delete next[key];
        delete baseEdits.current[key];
      } else {
        if (!(key in baseEdits.current)) baseEdits.current[key] = event.brief[key];
        next[key] = value;
      }
      return next;
    });
  }
  function resetBrief() {
    setBriefEdits({});
    baseEdits.current = {};
  }
  async function action(name: string, body: unknown) {
    if (pending.current) throw new Error('Please wait for the current request.');
    pending.current = true;
    refreshEpoch.current++;
    setBusy(true);
    setError('');
    try {
      const patch = { changes: briefEdits, base: baseEdits.current };
      if (name !== 'brief' && event?.status === 'draft' && briefDirty && draftBrief) {
        const saved = await eventApi<EventDetail>(eventId, 'brief', patch);
        setEvent(saved);
        resetBrief();
      }
      const data = await eventApi<EventDetail>(eventId, name, name === 'brief' ? patch : body);
      setEvent(data);
      if (name === 'brief') resetBrief();
      return data;
    } catch (e) {
      setError(errorText(e));
      throw e;
    } finally {
      pending.current = false;
      refreshEpoch.current++;
      setBusy(false);
    }
  }
  async function openTab(next: string) {
    if (busy) return;
    if (next !== 'planner' && event?.status === 'draft' && briefDirty && draftBrief) {
      try {
        await action('brief', {});
      } catch {
        return;
      }
    }
    setTab(next);
  }
  async function runResearch() {
    setTab('activities');
    setResearching(true);
    const requestId =
      researchRetry.current?.refinement === refinement
        ? researchRetry.current.id
        : crypto.randomUUID();
    researchRetry.current = { id: requestId, refinement };
    try {
      await action('research', { refinement, requestId });
      researchRetry.current = null;
    } catch {
    } finally {
      setResearching(false);
    }
  }
  if (!event || !draftBrief)
    return (
      <main className="page">
        <button className="back-link" onClick={() => nav('/dashboard')}>
          <ArrowLeft size={17} /> My events
        </button>
        {error ? <ErrorBox error={error} /> : <Loading text="Opening your event…" />}
      </main>
    );
  const ready = canResearchBrief(draftBrief);
  const tabs = [
    { id: 'planner', label: 'Planner', Icon: Sparkles },
    { id: 'activities', label: 'Activities', Icon: Compass },
    { id: 'guests', label: 'Guests', Icon: Users },
    { id: 'overview', label: 'Event & updates', Icon: CalendarDays },
  ];
  return (
    <main className="page event-page">
      <div className="breadcrumb">
        <button onClick={() => nav('/dashboard')}>My events</button>
        <ChevronRight size={14} />
        <span>{event.brief.title}</span>
      </div>
      <header className="page-header event-header">
        <div>
          <div className="event-heading">
            <h1>{event.brief.title}</h1>
            <Status status={event.status} />
          </div>
          <p>
            <MapPin size={16} />
            {event.brief.location || 'Location TBD'} <span className="header-separator">·</span>
            <CalendarDays size={16} />
            {displayDate(event.brief.date)}
          </p>
        </div>
        <div className="header-actions">
          {event.status !== 'draft' && event.status !== 'cancelled' && (
            <Button kind="secondary" onClick={() => nav(`/guest/${event.id}`)}>
              View guest page <ExternalLink size={16} />
            </Button>
          )}
          {event.status !== 'cancelled' && (
            <button
              className="icon-button more-button"
              title="Cancel event"
              onClick={() => {
                if (window.confirm('Cancel this event? Published guests will be notified.'))
                  void action('cancel', {}).catch(() => {});
              }}
            >
              <MoreHorizontal size={23} />
            </button>
          )}
        </div>
      </header>
      <nav className="event-tabs">
        {tabs.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => void openTab(id)} className={tab === id ? 'active' : ''}>
            <Icon size={18} />
            {label}
            {id === 'overview' && event.notices.some((n) => !n.read) && (
              <span className="tab-dot" />
            )}
            {id === 'activities' && event.selectedIds.length > 0 && (
              <span className="tab-count">{event.selectedIds.length}</span>
            )}
          </button>
        ))}
      </nav>
      <ErrorBox error={error} />
      {tab === 'planner' &&
        (event.status !== 'cancelled' ? (
          <Planner
            event={event}
            busy={busy}
            action={action}
            onResearch={runResearch}
            draftBrief={draftBrief}
            editBrief={editBrief}
            briefDirty={briefDirty}
            resetBrief={resetBrief}
          />
        ) : (
          <section className="panel published-panel">
            <Empty
              icon={<CheckCircle2 size={34} />}
              title="Your planning workspace"
              subtitle="This event has been cancelled. Your conversation remains available below."
            />
            <div className="published-history">
              {event.messages.map((m) => (
                <div className="history-message" key={m.id}>
                  <b>{m.role === 'assistant' ? 'Gatherly' : 'You'}</b>
                  <p>{m.text}</p>
                </div>
              ))}
            </div>
            <Button kind="secondary" onClick={() => setTab('overview')}>
              View event details
            </Button>
          </section>
        ))}
      {tab === 'activities' && (
        <div className="activities-layout">
          <section className="panel activities-panel">
            <div className="section-heading">
              <div>
                <h3>Find your perfect activity</h3>
                <p>Choose one activity or shortlist a few so guests can vote.</p>
              </div>
              <span className="feature-icon">
                <Compass size={24} />
              </span>
            </div>
            {event.status === 'draft' && (
              <div className="research-bar">
                <input
                  value={refinement}
                  onChange={(e) => setRefinement(e.target.value)}
                  placeholder="Refine by cuisine, activity, area, or preference"
                  maxLength={300}
                  disabled={busy}
                />
                <Button disabled={!ready || busy} onClick={runResearch}>
                  {busy ? <LoaderCircle size={17} className="spin" /> : <Search size={17} />}{' '}
                  {event.options.length ? 'Research again' : 'Research activities'}
                </Button>
              </div>
            )}
            {config.local && (
              <div className="info-box preview-info">
                <Sparkles size={16} /> Local preview shows illustrative activity concepts. Live
                venues and sources will be available when Cloudflare AI is enabled.
              </div>
            )}
            {event.researchFeedback && !busy && (
              <div className="research-feedback info-box" role="status">
                <p>{event.researchFeedback.message}</p>
                {event.researchFeedback.suggestions.length > 0 && (
                  <ul>
                    {event.researchFeedback.suggestions.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                )}
                {event.researchFeedback.sources.length > 0 && (
                  <div className="option-sources">
                    {event.researchFeedback.sources.map((source) => (
                      <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                        <ExternalLink size={13} />
                        {source.title}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
            {researching && <Loading text="Finding options for your group…" />}
            {event.options.length ? (
              <div className="option-stack">
                {event.options.map((option) => (
                  <OptionCard
                    key={option.id}
                    option={option}
                    headcount={event.brief.headcount}
                    chosen={event.selectedIds.includes(option.id)}
                    onSelect={
                      event.status === 'draft'
                        ? () => {
                            if (!busy)
                              void action('select', {
                                ids: event.selectedIds.includes(option.id)
                                  ? event.selectedIds.filter((id) => id !== option.id)
                                  : [...event.selectedIds, option.id],
                              }).catch(() => {});
                          }
                        : undefined
                    }
                    votes={
                      event.voting && event.status !== 'draft'
                        ? event.guests.filter((g) => g.votes.includes(option.id)).length
                        : undefined
                    }
                  />
                ))}
              </div>
            ) : !researching && !event.researchFeedback ? (
              <Empty
                icon={<Search size={29} />}
                title="Find something they'll love"
                subtitle={
                  ready
                    ? 'Your planner is ready to research activities for your group.'
                    : 'Enter a city, state or neighborhood in the event brief to start researching.'
                }
              >
                {!ready && (
                  <Button kind="secondary" onClick={() => setTab('planner')}>
                    Add event location <ArrowRight size={16} />
                  </Button>
                )}
              </Empty>
            ) : null}
          </section>
          <aside className="panel shortlist">
            <span className="feature-icon">
              <CheckCircle2 size={24} />
            </span>
            <h3>Your shortlist</h3>
            <p>
              {event.selectedIds.length === 0
                ? 'Select the activities you would like to offer your guests.'
                : `${event.selectedIds.length} ${event.selectedIds.length === 1 ? 'option' : 'options'} selected. ${event.selectedIds.length > 1 ? 'Guests can vote for multiple options.' : 'Your guests can RSVP to this activity.'}`}
            </p>
            {event.options
              .filter((o) => event.selectedIds.includes(o.id))
              .map((o) => (
                <div className="shortlist-item" key={o.id}>
                  <Check size={17} />
                  {o.name}
                </div>
              ))}
            <Button disabled={!event.selectedIds.length} onClick={() => setTab('guests')}>
              Continue to guests <ArrowRight size={16} />
            </Button>
          </aside>
        </div>
      )}
      {tab === 'guests' && (
        <GuestsPanel event={event} action={action} busy={busy} config={config} />
      )}
      {tab === 'overview' && (
        <EventOverview event={event} action={action} user={user} busy={busy} />
      )}
    </main>
  );
}

function calendarFile(view: GuestView) {
  if (!view.brief.date) return;
  const escape = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
  const date = view.brief.date.replaceAll('-', '');
  const time = view.brief.time.replace(':', '');
  const option = view.options.find((o) => o.id === view.finalOptionId);
  const line = view.brief.time
    ? `DTSTART;TZID=${view.brief.timezone}:${date}T${time}00`
    : `DTSTART;VALUE=DATE:${date}`;
  const data = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gatherly//Event//EN',
    'BEGIN:VEVENT',
    `UID:${view.id}@gatherly.app`,
    `DTSTAMP:${new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d+Z/, 'Z')}`,
    line,
    `SUMMARY:${escape(view.brief.title)}`,
    `LOCATION:${escape(option?.address || view.brief.location)}`,
    `DESCRIPTION:${escape(view.brief.description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([data], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'gatherly-event.ics';
  a.click();
  URL.revokeObjectURL(url);
}
function GuestPage({
  id,
  token,
  user,
  nav,
  logout,
}: {
  id: string;
  token?: string;
  user: User;
  nav: Navigate;
  logout: () => void;
}) {
  const [view, setView] = useState<GuestView | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(firstName(user.email));
  const [rsvp, setRsvp] = useState<'yes' | 'no' | null>(null);
  const [votes, setVotes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const joined = useRef(false);
  useEffect(() => {
    let active = true;
    eventApi<GuestView>(id, 'guest')
      .then((v) => {
        if (active) {
          setView(v);
          setRsvp(v.guest?.rsvp === 'pending' ? null : v.guest?.rsvp || null);
          setVotes(v.guest?.votes || []);
          joined.current = true;
        }
      })
      .catch((e) => {
        if (active && !token) setError(errorText(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const interval = setInterval(() => {
      if (joined.current)
        eventApi<GuestView>(id, 'guest')
          .then((v) => {
            if (active) setView(v);
          })
          .catch(() => {});
    }, 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [id, token]);
  async function join() {
    setBusy(true);
    setError('');
    try {
      const v = await eventApi<GuestView>(id, 'join', { token, name });
      setView(v);
      setRsvp(v.guest?.rsvp === 'pending' ? null : v.guest?.rsvp || null);
      setVotes(v.guest?.votes || []);
      joined.current = true;
      nav(`/guest/${id}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function respond() {
    if (!rsvp) return;
    setBusy(true);
    setError('');
    try {
      const v = await eventApi<GuestView>(id, 'rsvp', { rsvp, votes: rsvp === 'yes' ? votes : [] });
      setView(v);
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="guest-page">
      <header className="guest-nav">
        <Logo />
        <div>
          <span className="verified-label">
            <ShieldCheck size={16} /> Verified guest
          </span>
          <Avatar name={user.email} />
          <button className="icon-button" title="Sign out" onClick={logout}>
            <LogOut size={19} />
          </button>
        </div>
      </header>
      {loading ? (
        <Loading />
      ) : !view ? (
        <main className="join-wrap">
          <div className="panel join-panel">
            <span className="feature-icon">
              <Mail size={25} />
            </span>
            <h2>{token ? 'Join the event' : 'Event unavailable'}</h2>
            <p>
              {token
                ? 'Your email is verified. Enter the name you would like other guests to see.'
                : 'Open your invitation link to access the event.'}
            </p>
            <ErrorBox error={error} />
            {token && (
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  void join();
                }}
              >
                <label>
                  Your name
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    required
                  />
                </label>
                <label>
                  Verified email
                  <input value={user.email} readOnly />
                </label>
                <Button type="submit" disabled={busy}>
                  Join event <ArrowRight size={17} />
                </Button>
              </form>
            )}
          </div>
        </main>
      ) : (
        <main className="guest-main">
          <section className="guest-hero">
            <div className="guest-hero-decoration">
              <PartyPopper size={73} />
            </div>
            <Status status={view.status} />
            <span className="eyebrow">YOU'RE INVITED</span>
            <h1>{view.brief.title}</h1>
            <p>{view.brief.description || view.brief.occasion || 'A chance to get together.'}</p>
            <div className="guest-hero-details">
              <span>
                <CalendarDays size={20} />
                {displayDate(view.brief.date)}
                {view.brief.time ? ` · ${view.brief.time}` : ''}
              </span>
              <span>
                <MapPin size={20} />
                {view.brief.location || 'Location TBD'}
              </span>
            </div>
            {view.brief.date && (
              <Button kind="secondary" onClick={() => calendarFile(view)}>
                <CalendarPlus size={17} /> Add to calendar
              </Button>
            )}
          </section>
          <ErrorBox error={error} />
          <div className="guest-event-grid">
            <div>
              <section className="panel guest-rsvp">
                <div className="section-heading">
                  <div>
                    <h3>
                      {view.status === 'cancelled'
                        ? 'Event cancelled'
                        : view.status === 'collecting'
                          ? 'Can you make it?'
                          : 'RSVPs are closed'}
                    </h3>
                    <p>
                      {view.deadline
                        ? `RSVP by ${new Date(view.deadline).toLocaleString('en-US', { timeZone: view.brief.timezone, dateStyle: 'medium', timeStyle: 'short' })}`
                        : ''}
                    </p>
                  </div>
                  <span className="feature-icon">
                    <Users size={21} />
                  </span>
                </div>
                {view.guest && view.status === 'collecting' ? (
                  <>
                    <div className="rsvp-choices">
                      <button
                        className={rsvp === 'yes' ? 'rsvp-choice selected' : 'rsvp-choice'}
                        onClick={() => {
                          setRsvp('yes');
                          setSaved(false);
                        }}
                      >
                        <CheckCircle2 size={22} /> I'm going
                      </button>
                      <button
                        className={rsvp === 'no' ? 'rsvp-choice selected' : 'rsvp-choice'}
                        onClick={() => {
                          setRsvp('no');
                          setSaved(false);
                        }}
                      >
                        <X size={22} /> Can't make it
                      </button>
                    </div>
                    {view.voting && rsvp === 'yes' && (
                      <div className="guest-voting">
                        <h3>What sounds good?</h3>
                        <p>Choose every activity you would enjoy.</p>
                        <div className="option-stack">
                          {view.options.map((o) => (
                            <OptionCard
                              key={o.id}
                              option={o}
                              chosen={votes.includes(o.id)}
                              onSelect={() => {
                                setSaved(false);
                                setVotes((old) =>
                                  old.includes(o.id)
                                    ? old.filter((x) => x !== o.id)
                                    : [...old, o.id],
                                );
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    <Button disabled={!rsvp || busy} onClick={respond}>
                      {saved ? 'Response saved!' : 'Save my response'}
                      <Check size={17} />
                    </Button>
                  </>
                ) : view.guest ? (
                  <div className="info-box">
                    Your RSVP:{' '}
                    <b>
                      {view.guest.rsvp === 'yes'
                        ? 'Attending'
                        : view.guest.rsvp === 'no'
                          ? 'Declined'
                          : 'No response'}
                    </b>
                  </div>
                ) : (
                  <div className="info-box">You're viewing the event as its organizer.</div>
                )}
              </section>
              {(!view.voting || view.status !== 'collecting') && view.options.length > 0 && (
                <section className="panel guest-rsvp">
                  <h3>{view.finalOptionId ? 'The activity' : 'Activity options'}</h3>
                  <div className="option-stack">
                    {view.options.map((o) => (
                      <OptionCard key={o.id} option={o} />
                    ))}
                  </div>
                </section>
              )}
            </div>
            <div>
              <section className="panel attendance">
                <h3>Who's coming?</h3>
                <div className="attendance-count">
                  <Users size={23} />
                  <strong>{view.counts.yes}</strong>
                  <span>going</span>
                </div>
                <p>Gatherly keeps the organizer updated on everyone's responses.</p>
              </section>
              <Board
                posts={view.posts}
                user={user}
                disabled={view.status === 'cancelled'}
                submit={async (text, parentId) =>
                  setView(await eventApi<GuestView>(id, 'guest-post', { text, parentId }))
                }
              />
            </div>
          </div>
        </main>
      )}
      <footer className="guest-footer">
        <Logo />
        <span>Made for meaningful moments.</span>
      </footer>
    </div>
  );
}

function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [config, setConfig] = useState<Config>(defaultConfig);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const nav: Navigate = (next) => {
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next);
      setPath(next);
      window.scrollTo({ top: 0 });
    }
  };
  useEffect(() => {
    const pop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', pop);
    void Promise.all([api<Config>('/config'), api<{ user: User | null }>('/session')])
      .then(([c, s]) => {
        setConfig(c);
        setUser(s.user);
      })
      .catch((e) => setError(errorText(e)))
      .finally(() => setReady(true));
    return () => window.removeEventListener('popstate', pop);
  }, []);
  const guestMatch = path.match(/^\/(?:join|guest)\/([a-f\d-]{36})(?:\/([a-f\d]{48}))?$/i);
  const eventMatch = path.match(/^\/events\/([a-f\d-]{36})$/i);
  async function logout() {
    try {
      await api('/auth/logout', {});
      setUser(null);
      if (!guestMatch) nav('/');
    } catch (e) {
      setError(errorText(e));
    }
  }
  function authDone(value: User) {
    setUser(value);
    if (!guestMatch) nav('/dashboard');
  }
  if (!ready) return <Loading text="Getting Gatherly ready…" />;
  if (error && !user)
    return (
      <div className="page">
        <ErrorBox error={error} />
        <Button onClick={() => window.location.reload()}>Retry</Button>
      </div>
    );
  if (guestMatch) {
    if (!user) return <Auth config={config} guest onAuth={authDone} nav={nav} />;
    return (
      <GuestPage
        key={guestMatch[1]}
        id={guestMatch[1]}
        token={guestMatch[2]}
        user={user}
        nav={nav}
        logout={logout}
      />
    );
  }
  if (!user) {
    if (path === '/')
      return (
        <Landing
          config={config}
          nav={nav}
          demo={async () => {
            const res = await api<{ user: User }>('/auth/demo', {});
            authDone(res.user);
          }}
        />
      );
    return <Auth config={config} nav={nav} onAuth={authDone} />;
  }
  return (
    <Shell
      user={user}
      config={config}
      nav={nav}
      active={path.startsWith('/events') ? '/events' : '/dashboard'}
      logout={logout}
    >
      {error && <ErrorBox error={error} />}{' '}
      {eventMatch ? (
        <EventWorkspace
          key={eventMatch[1]}
          eventId={eventMatch[1]}
          user={user}
          config={config}
          nav={nav}
        />
      ) : (
        <Dashboard key={path} user={user} config={config} nav={nav} all={path === '/events'} />
      )}
    </Shell>
  );
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
