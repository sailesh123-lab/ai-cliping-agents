import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import { StudioProvider } from './context/StudioContext';
import { AdminView } from './views/AdminView';
import { AgentChatView } from './views/AgentChatView';
import { ApiConnectionsView } from './views/ApiConnectionsView';
import { AuthView } from './views/AuthView';
import { CandidatesView } from './views/CandidatesView';
import { ChannelsView } from './views/ChannelsView';
import { ClipEditorView } from './views/ClipEditorView';
import { ColabMcpView } from './views/ColabMcpView';
import { DashboardView } from './views/DashboardView';
import { DiscoverView } from './views/DiscoverView';
import { ExportedClipsView } from './views/ExportedClipsView';
import { HookTimelineView } from './views/HookTimelineView';
import { LandingView } from './views/LandingView';
import { LibraryView } from './views/LibraryView';
import { ModelManagerView } from './views/ModelManagerView';
import { ReviewPipelineView } from './views/ReviewPipelineView';
import { SettingsView } from './views/SettingsView';
import { StoryStudioView } from './views/StoryStudioView';
import { SubscriptionView } from './views/SubscriptionView';
import { ThemesView } from './views/ThemesView';
import { TranscriptStudioView } from './views/TranscriptStudioView';
import { ViralMonetizeView } from './views/ViralMonetizeView';

function RootRoute() {
  const { user, guestEntered, authLoading } = useAuth();
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[var(--app-canvas)] text-[var(--app-text-muted)] flex items-center justify-center text-sm">
        Loading workspace...
      </div>
    );
  }
  if (!user && !guestEntered) {
    return <LandingView />;
  }
  return (
    <Layout>
      <DashboardView />
    </Layout>
  );
}

function StudioRoute({ children }: { children: React.ReactNode }) {
  return <Layout>{children}</Layout>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <PreferencesProvider>
          <StudioProvider>
            <Routes>
              {/* Public Pages */}
              <Route path="/" element={<RootRoute />} />
              <Route path="/landing" element={<LandingView />} />
              <Route path="/login" element={<AuthView initialMode="signin" />} />
              <Route path="/signup" element={<AuthView initialMode="signup" />} />

              {/* Studio Workspace Routes (all existing routes preserved) */}
              <Route path="/dashboard" element={<StudioRoute><DashboardView /></StudioRoute>} />
              <Route path="/agent" element={<StudioRoute><AgentChatView /></StudioRoute>} />
              <Route path="/discover" element={<StudioRoute><DiscoverView /></StudioRoute>} />
              <Route path="/hook-timeline" element={<StudioRoute><HookTimelineView /></StudioRoute>} />
              <Route path="/pipeline" element={<StudioRoute><ReviewPipelineView /></StudioRoute>} />
              <Route path="/channels" element={<StudioRoute><ChannelsView /></StudioRoute>} />
              <Route path="/library" element={<StudioRoute><LibraryView /></StudioRoute>} />
              <Route path="/transcripts" element={<StudioRoute><TranscriptStudioView /></StudioRoute>} />
              <Route path="/candidates" element={<StudioRoute><CandidatesView /></StudioRoute>} />
              <Route path="/editor" element={<StudioRoute><ClipEditorView /></StudioRoute>} />
              <Route path="/exports" element={<StudioRoute><ExportedClipsView /></StudioRoute>} />
              <Route path="/stories" element={<StudioRoute><StoryStudioView /></StudioRoute>} />
              <Route path="/growth" element={<StudioRoute><ViralMonetizeView /></StudioRoute>} />
              <Route path="/colab" element={<StudioRoute><ColabMcpView /></StudioRoute>} />
              <Route path="/models" element={<StudioRoute><ModelManagerView /></StudioRoute>} />
              <Route path="/connections" element={<StudioRoute><ApiConnectionsView /></StudioRoute>} />
              <Route path="/themes" element={<StudioRoute><ThemesView /></StudioRoute>} />
              <Route path="/subscription" element={<StudioRoute><SubscriptionView /></StudioRoute>} />
              <Route path="/admin" element={<StudioRoute><AdminView /></StudioRoute>} />
              <Route path="/settings" element={<StudioRoute><SettingsView /></StudioRoute>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </StudioProvider>
        </PreferencesProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
