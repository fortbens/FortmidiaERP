import { useEffect, useState } from 'react';
import { Building2, LayoutDashboard, Newspaper } from 'lucide-react';
import { FortMidiaProvider, useFortMidia } from './context/FortMidiaContext';
import { isSafeMediaUrl } from './utils/videoEmbed';
import { Navbar } from './components/public/Navbar';
import { HeroSection } from './components/public/HeroSection';
import { NewsSection } from './components/public/NewsSection';
import { OutdoorMapSection } from './components/public/OutdoorMapSection';
import { ProductsSection } from './components/public/ProductsSection';
import { GallerySection } from './components/public/GallerySection';
import { PodcastSection } from './components/public/PodcastSection';
import { YouTubeChannelSection } from './components/public/YouTubeChannelSection';
import { CimbajuExpansionSection } from './components/public/CimbajuExpansionSection';
import { AwardsTrophyPortal } from './components/public/AwardsTrophyPortal';
import { FalaCidadaoSection } from './components/public/FalaCidadaoSection';
import { FalaCidadaoModal } from './components/public/FalaCidadaoModal';
import { FortNewsPortal } from './components/public/FortNewsPortal';
import { ClientPortalBoard } from './components/public/ClientPortalBoard';
import { InstitutionalPresentation } from './components/public/InstitutionalPresentation';
import { Footer } from './components/public/Footer';
import { ProposalModal } from './components/public/ProposalModal';
import { WhatsAppBubble } from './components/public/WhatsAppBubble';
import { CmsPopupModal } from './components/public/CmsPopupModal';
import { AdminDashboard } from './components/admin/AdminDashboard';

type AppRouteView = 'public' | 'fortnews' | 'cliente' | 'apresentacao' | 'admin';
type DomainContext = 'fortnews' | 'fortmidia' | 'preview';
type PublicTheme = 'dark' | 'light';

const PUBLIC_THEME_STORAGE_KEY = 'fortmidia_public_theme';

function readStoredPublicTheme(): PublicTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(PUBLIC_THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'dark';
}

function detectFaviconMime(url: string): string {
  const lower = url.toLowerCase();
  if (lower.startsWith('data:image/svg+xml') || lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.startsWith('data:image/x-icon') || lower.endsWith('.ico')) return 'image/x-icon';
  if (lower.startsWith('data:image/webp') || lower.endsWith('.webp')) return 'image/webp';
  if (lower.startsWith('data:image/jpeg') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  return 'image/png';
}

function DynamicFaviconSync({ view }: { view: AppRouteView }) {
  const { siteSettings, newsPortalSettings } = useFortMidia();

  useEffect(() => {
    const candidate = (
      view === 'fortnews'
        ? newsPortalSettings.faviconUrl || newsPortalSettings.logoUrl
        : siteSettings.faviconUrl || siteSettings.logoUrl
    )?.trim();

    if (!candidate || !isSafeMediaUrl(candidate)) return;

    const mimeType = detectFaviconMime(candidate);

    const replaceLink = (rel: string) => {
      const existing = document.querySelectorAll<HTMLLinkElement>(`link[rel="${rel}"]`);
      existing.forEach((node) => node.remove());
      const link = document.createElement('link');
      link.rel = rel;
      if (rel !== 'apple-touch-icon') {
        link.type = mimeType;
      }
      link.href = candidate;
      document.head.appendChild(link);
    };

    replaceLink('icon');
    replaceLink('shortcut icon');
    replaceLink('apple-touch-icon');
  }, [
    view,
    siteSettings.faviconUrl,
    siteSettings.logoUrl,
    newsPortalSettings.faviconUrl,
    newsPortalSettings.logoUrl,
  ]);

  return null;
}

function FortMidiaYouTubeBlock({ theme }: { theme: PublicTheme }) {
  const { siteSettings } = useFortMidia();
  return (
    <YouTubeChannelSection
      variant="fortmidia"
      theme={theme}
      channelUrl={siteSettings.youtubeUrl}
      enabled={siteSettings.showYoutubeLatest !== false}
      title={siteSettings.youtubeSectionTitle || 'Últimos Vídeos no YouTube'}
      maxVideos={siteSettings.youtubeMaxVideos || 6}
      accentColor={siteSettings.primaryColor || '#fa6607'}
    />
  );
}

function detectDomainContext(): DomainContext {
  if (typeof window === 'undefined') return 'preview';
  const hostname = window.location.hostname.toLowerCase();

  if (
    hostname === 'fortnews.com.br' ||
    hostname === 'www.fortnews.com.br' ||
    hostname === 'jornalfortnews.com.br' ||
    hostname === 'www.jornalfortnews.com.br'
  ) {
    return 'fortnews';
  }

  if (hostname === 'fortmidia.com.br' || hostname === 'www.fortmidia.com.br') {
    return 'fortmidia';
  }

  return 'preview';
}

function detectInitialRoute(): AppRouteView {
  if (typeof window === 'undefined') return 'public';

  const domain = detectDomainContext();
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const hash = window.location.hash.toLowerCase();
  const combined = `${path} ${hash}`;

  // Rotas administrativas protegidas por login (/admin, /crm, /sistema, /dashboard, /painel)
  if (
    /(?:^|\/|#\/)(admin|crm|sistema|dashboard|painel)(?:\/|\?|$|\s)/.test(combined)
  ) {
    return 'admin';
  }

  // Em fortnews.com.br, qualquer outra rota abre diretamente o Portal Público FortNews
  if (domain === 'fortnews') {
    return 'fortnews';
  }

  if (/(?:^|\/|#\/)apresentacao(?:\/|$|\s)/.test(combined)) {
    return 'apresentacao';
  }
  if (/(?:^|\/|#\/)cliente(?:\/|$|\s)/.test(combined)) {
    return 'cliente';
  }
  if (/(?:^|\/|#\/)fortnews(?:\/|$|\s)/.test(combined)) {
    return 'fortnews';
  }

  // Em fortmidia.com.br, abre diretamente a interface da Agência / CRM FortMídia
  if (domain === 'fortmidia') {
    return 'public';
  }

  // Fallback opcional de build target (quando configurado manualmente)
  const appTarget = (import.meta.env.VITE_APP_TARGET || '').toLowerCase();
  if (appTarget === 'fortnews') {
    return 'fortnews';
  }
  return 'public';
}

function detectFalaCidadaoDeepLink(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const searchParams = new URLSearchParams(window.location.search);
    const hashQuery = hash.includes('?') ? hash.split('?')[1] : '';
    const hashParams = new URLSearchParams(hashQuery);

    const canalParam = (searchParams.get('canal') || hashParams.get('canal') || '').toLowerCase();
    if (canalParam === 'fala-cidadao' || canalParam === 'falacidadao') {
      return true;
    }
    if (searchParams.has('fala-cidadao') || hashParams.has('fala-cidadao')) {
      return true;
    }
    return /(?:^|\/|#\/)fala[-_]?cidadao(?:\/|\?|$)/i.test(`${path} ${hash}`);
  } catch {
    return false;
  }
}

function detectAwardsDeepLink(): {
  active: boolean;
  tab: 'votacao' | 'cadastro' | 'regulamento';
} {
  if (typeof window === 'undefined') return { active: false, tab: 'votacao' };
  try {
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const searchParams = new URLSearchParams(window.location.search);
    const hashQuery = hash.includes('?') ? hash.split('?')[1] : '';
    const hashParams = new URLSearchParams(hashQuery);

    const canalParam = (searchParams.get('canal') || hashParams.get('canal') || '').toLowerCase();
    const abaParam = (searchParams.get('aba') || hashParams.get('aba') || '').toLowerCase();
    const resolvedTab: 'votacao' | 'cadastro' | 'regulamento' =
      abaParam === 'cadastro'
        ? 'cadastro'
        : abaParam === 'regulamento'
          ? 'regulamento'
          : 'votacao';

    const matched =
      canalParam === 'melhores-do-ano' ||
      canalParam === 'melhoresdoano' ||
      searchParams.has('melhores-do-ano') ||
      hashParams.has('melhores-do-ano') ||
      /(?:^|\/|#\/)melhores[-_]?do[-_]?ano(?:\/|\?|$)/i.test(`${path} ${hash}`);

    return { active: matched, tab: resolvedTab };
  } catch {
    return { active: false, tab: 'votacao' };
  }
}

export default function App() {
  const [domainContext] = useState<DomainContext>(detectDomainContext);
  const [view, setView] = useState<AppRouteView>(detectInitialRoute);
  const [proposalOpen, setProposalOpen] = useState(false);
  const [falaCidadaoOpen, setFalaCidadaoOpen] = useState<boolean>(detectFalaCidadaoDeepLink);
  const [awardsDeepLink, setAwardsDeepLink] = useState(detectAwardsDeepLink);
  const [selectedQuota, setSelectedQuota] = useState('Cota Master FortNews Podcast');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [publicTheme, setPublicTheme] = useState<PublicTheme>(readStoredPublicTheme);

  const isPreviewOrLocal = domainContext === 'preview';

  const togglePublicTheme = () => {
    setPublicTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(PUBLIC_THEME_STORAGE_KEY, publicTheme);
    } catch {
      // Ignore storage quota/privacy restrictions
    }
    const root = document.documentElement;
    const useDarkClass = view !== 'public' || publicTheme === 'dark';
    root.classList.toggle('dark', useDarkClass);
    root.setAttribute('data-public-theme', publicTheme);
  }, [publicTheme, view]);

  useEffect(() => {
    const titleByView: Record<AppRouteView, string> = {
      public: 'CRM FORTMIDIA',
      admin: 'CRM FORTMIDIA · Sistema',
      fortnews: 'Portal Jornal FortNews · CIMBAJU',
      cliente: 'CRM FORTMIDIA · Pipeline',
      apresentacao: 'CRM FORTMIDIA · Apresentação',
    };
    document.title = titleByView[view] || 'CRM FORTMIDIA';
  }, [view]);

  useEffect(() => {
    const onHashOrPop = (event: Event) => {
      const state =
        'state' in event
          ? ((event as PopStateEvent).state as { fortAdminGuard?: boolean } | null | undefined)
          : undefined;
      if (state?.fortAdminGuard) {
        setView('admin');
        return;
      }
      setView(detectInitialRoute());
      if (detectFalaCidadaoDeepLink()) {
        setFalaCidadaoOpen(true);
      }
      const nextAwards = detectAwardsDeepLink();
      if (nextAwards.active) {
        setAwardsDeepLink(nextAwards);
      }
    };
    const onQuotaExceeded = () => {
      setMapsQuotaExceeded(true);
    };
    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => {
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
    };
  }, []);

  const updateRouteUrl = (cleanPath: string, hashPath: string) => {
    try {
      if (domainContext !== 'preview' && window.history?.pushState) {
        window.history.pushState({}, '', cleanPath);
      } else {
        window.location.hash = hashPath;
      }
    } catch {
      window.location.hash = hashPath;
    }
  };

  const navigateToAdmin = () => {
    updateRouteUrl('/crm', '#/crm');
    setView('admin');
    window.scrollTo({ top: 0 });
  };

  const navigateToPublic = () => {
    if (domainContext === 'fortnews') {
      updateRouteUrl('/', '#/');
      setView('fortnews');
      window.scrollTo({ top: 0 });
      return;
    }
    updateRouteUrl('/', '#/');
    setView('public');
    window.scrollTo({ top: 0 });
  };

  const navigateToFortNews = () => {
    updateRouteUrl(domainContext === 'fortnews' ? '/' : '/fortnews', '#/fortnews');
    setView('fortnews');
    window.scrollTo({ top: 0 });
  };

  const navigateToClientPortal = () => {
    updateRouteUrl('/cliente', '#/cliente');
    setView('cliente');
    window.scrollTo({ top: 0 });
  };

  const navigateToPresentation = () => {
    updateRouteUrl('/apresentacao', '#/apresentacao');
    setView('apresentacao');
    window.scrollTo({ top: 0 });
  };

  const navigateToFalaCidadao = () => {
    setFalaCidadaoOpen(true);
  };

  const closeFalaCidadaoModal = () => {
    setFalaCidadaoOpen(false);
    if (typeof window !== 'undefined' && detectFalaCidadaoDeepLink()) {
      const targetClean = domainContext === 'fortnews' ? '/' : view === 'fortnews' ? '/fortnews' : '/';
      const targetHash = view === 'fortnews' ? '#/fortnews' : '#/';
      updateRouteUrl(targetClean, targetHash);
    }
  };

  const closeAwardsDeepLink = () => {
    setAwardsDeepLink({ active: false, tab: 'votacao' });
    if (typeof window !== 'undefined' && detectAwardsDeepLink().active) {
      const targetClean = domainContext === 'fortnews' ? '/' : view === 'fortnews' ? '/fortnews' : '/';
      const targetHash = view === 'fortnews' ? '#/fortnews' : '#/';
      updateRouteUrl(targetClean, targetHash);
    }
  };

  const scrollToAwardsSection = () => {
    window.setTimeout(() => {
      document.getElementById('melhores-do-ano')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  useEffect(() => {
    if (view === 'public' && awardsDeepLink.active) {
      scrollToAwardsSection();
    }
  }, [view, awardsDeepLink.active]);

  const handleOpenProposal = (quotaName?: string) => {
    if (quotaName) {
      setSelectedQuota(quotaName);
    }
    setProposalOpen(true);
  };

  return (
    <FortMidiaProvider>
      <DynamicFaviconSync view={view} />
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {view === 'admin' ? (
        <AdminDashboard
          onBackToPortal={navigateToPublic}
          onOpenFortNewsPortal={navigateToFortNews}
        />
      ) : view === 'fortnews' ? (
        <FortNewsPortal
          onBackToHolding={
            domainContext === 'fortnews'
              ? () => {
                  window.location.href = 'https://fortmidia.com.br';
                }
              : navigateToPublic
          }
          onOpenFalaCidadao={navigateToFalaCidadao}
          initialFalaCidadaoOpen={falaCidadaoOpen}
          onCloseFalaCidadao={closeFalaCidadaoModal}
          initialAwardsOpen={awardsDeepLink.active}
          initialAwardsTab={awardsDeepLink.tab}
          onCloseAwards={closeAwardsDeepLink}
          onOpenAdmin={navigateToAdmin}
        />
      ) : view === 'cliente' ? (
        <ClientPortalBoard onBackToPortal={navigateToPublic} />
      ) : view === 'apresentacao' ? (
        <InstitutionalPresentation
          onBackToPortal={navigateToPublic}
          onOpenProposal={handleOpenProposal}
          onOpenFortNews={navigateToFortNews}
        />
      ) : (
        <div
          className={`min-h-screen transition-colors duration-200 ${
            publicTheme === 'light'
              ? 'public-theme-light bg-[#F8F9FB] text-zinc-900'
              : 'text-[#F5F5F7]'
          }`}
          style={publicTheme === 'dark' ? { backgroundColor: 'var(--fort-bg)' } : undefined}
        >
          <Navbar
            onOpenProposal={handleOpenProposal}
            onOpenFortNews={navigateToFortNews}
            onOpenFalaCidadao={() => setFalaCidadaoOpen(true)}
            onOpenAwards={scrollToAwardsSection}
            theme={publicTheme}
            onToggleTheme={togglePublicTheme}
          />
          <main>
            <HeroSection
              onOpenProposal={handleOpenProposal}
              onOpenFortNews={navigateToFortNews}
            />
            <NewsSection onOpenFortNews={navigateToFortNews} />
            <ProductsSection onSelectQuota={handleOpenProposal} />
            <OutdoorMapSection onSelectOutdoor={handleOpenProposal} />
            <GallerySection onOpenProposal={handleOpenProposal} />
            <PodcastSection />
            <FortMidiaYouTubeBlock theme={publicTheme} />
            <CimbajuExpansionSection onOpenProposal={handleOpenProposal} />
            <section
              id="melhores-do-ano"
              aria-label="Troféu Melhores do Ano"
              className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8"
            >
              <AwardsTrophyPortal
                variant={publicTheme}
                initialTab={awardsDeepLink.tab}
              />
            </section>
            <FalaCidadaoSection onOpenModal={() => setFalaCidadaoOpen(true)} />
          </main>
          <Footer
            onOpenAdmin={navigateToAdmin}
            onOpenFortNews={navigateToFortNews}
            onOpenClientPortal={navigateToClientPortal}
            onOpenPresentation={navigateToPresentation}
            onOpenFalaCidadao={() => setFalaCidadaoOpen(true)}
            onOpenAwards={scrollToAwardsSection}
          />
          <WhatsAppBubble />
          <CmsPopupModal onOpenProposal={handleOpenProposal} />
          <FalaCidadaoModal
            isOpen={falaCidadaoOpen}
            onClose={closeFalaCidadaoModal}
            brand="fortmidia"
          />
          <ProposalModal
            isOpen={proposalOpen}
            initialQuota={selectedQuota}
            onClose={() => setProposalOpen(false)}
          />
        </div>
      )}

      {/* Seletor rápido de navegação multi-domínio exclusivo para localhost / preview */}
      {isPreviewOrLocal && (
        <nav
          aria-label="Navegação rápida de ambientes"
          className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-1 rounded-xl border border-white/15 bg-[#0D0D10]/95 p-1 shadow-2xl backdrop-blur-md"
        >
          <button
            type="button"
            onClick={navigateToPublic}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              view === 'public' || view === 'apresentacao' || view === 'cliente'
                ? 'bg-[#fa6607] text-white'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">FortMídia</span>
          </button>
          <button
            type="button"
            onClick={navigateToFortNews}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              view === 'fortnews'
                ? 'bg-[#fa6607] text-white'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">FortNews</span>
          </button>
          <button
            type="button"
            onClick={navigateToAdmin}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              view === 'admin'
                ? 'bg-[#fa6607] text-white'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">CRM / Admin</span>
          </button>
        </nav>
      )}
    </FortMidiaProvider>
  );
}
