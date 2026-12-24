import { Route, Routes } from 'react-router';
import { AdminPage } from './pages/AdminPage.tsx';
import { CalendarPage } from './pages/CalendarPage.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { MyBookingsPage } from './pages/MyBookingsPage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { RegisterPage } from './pages/RegisterPage.tsx';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/start" element={<RegisterPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/my" element={<MyBookingsPage />} />
      <Route path="/c/:slug" element={<CalendarPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
