import React from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { LayoutDashboard, PlayCircle, FileAudio, Settings } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Configure from './pages/Configure';
import Progress from './pages/Progress';
import Results from './pages/Results';
import { AppProvider } from './store';

function NavItem({ to, icon: Icon, label }: { to: string, icon: any, label: string }) {
  const location = useLocation();
  const isActive = location.pathname === to;

  return (
    <Link
      to={to}
      className={`relative flex items-center gap-2 px-5 py-2.5 rounded-full transition-all duration-200 font-medium text-sm ${
        isActive
          ? 'text-white'
          : 'text-stone-500 hover:text-[#3F5961] hover:bg-stone-100'
      }`}
    >
      {isActive && (
        <motion.div
          layoutId="nav-pill"
          className="absolute inset-0 bg-[#7EACB5] rounded-full"
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
        />
      )}
      <span className="relative z-10 flex items-center gap-2">
        <Icon size={18} className={isActive ? 'text-white' : 'text-stone-400'} />
        <span className="hidden sm:inline">{label}</span>
      </span>
    </Link>
  );
}

function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#FFF4EA] flex flex-col font-sans selection:bg-[#D7EAED] selection:text-[#7EACB5]">
      <header className="pt-6 pb-4 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="bg-[#7EACB5] text-white p-2.5 rounded-2xl shadow-sm">
              <FileAudio size={22} />
            </div>
            <span className="text-2xl font-display font-bold text-[#3F5961] tracking-tight">AlphaVoice</span>
          </div>
          <nav className="flex items-center gap-1 bg-white p-1.5 rounded-full shadow-[0_2px_10px_rgba(0,0,0,0.02)] border border-stone-100">
            <NavItem to="/" icon={Settings} label="Configure" />
            <NavItem to="/progress" icon={PlayCircle} label="Progress" />
            <NavItem to="/results" icon={LayoutDashboard} label="Results" />
          </nav>
        </div>
      </header>
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {children}
      </main>
      <Toaster
        position="bottom-right"
        toastOptions={{
          className: 'rounded-2xl shadow-lg border border-stone-100 text-sm font-medium text-[#3F5961]',
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Router>
        <Layout>
          <AnimatePresence mode="wait">
            <Routes>
              <Route path="/" element={<Configure />} />
              <Route path="/progress" element={<Progress />} />
              <Route path="/results" element={<Results />} />
            </Routes>
          </AnimatePresence>
        </Layout>
      </Router>
    </AppProvider>
  );
}
