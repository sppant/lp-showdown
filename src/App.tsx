import { Route, Routes } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import Home from '@/pages/Home';
import HallOfFame from '@/pages/HallOfFame';
import Statistics from '@/pages/Statistics';
import Admin from '@/pages/Admin';
import NotFound from '@/pages/NotFound';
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
          <Route path="/hall-of-fame" element={<HallOfFame />} />
          <Route path="/statistics" element={<Statistics />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
