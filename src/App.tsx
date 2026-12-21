import { Navigate, Route, Routes } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import Home from '@/pages/Home';
import Bracket from '@/pages/Bracket';
import Statistics from '@/pages/Statistics';
import Admin from '@/pages/Admin';
import Play from '@/pages/Play';
import NotFound from '@/pages/NotFound';
import Privacy from '@/pages/Privacy';
import Terms from '@/pages/Terms';
import { ScrollToTop } from '@/components/ScrollToTop';
import { PageTracker } from '@/components/PageTracker';

export default function App() {
  return (
    <div className="grain vignette relative flex min-h-dvh flex-col bg-ink-950">
      <ScrollToTop />
      <PageTracker />
      <Header />
      <main className="relative z-10 flex-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/hall-of-fame" element={<Navigate to="/bracket" replace />} />
          <Route path="/bracket" element={<Bracket />} />
          <Route path="/statistics" element={<Statistics />} />
          <Route path="/play" element={<Play />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
