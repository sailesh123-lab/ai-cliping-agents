import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { StudioProvider } from './context/StudioContext';
import { AgentChatView } from './views/AgentChatView';
import { ApiConnectionsView } from './views/ApiConnectionsView';
import { CandidatesView } from './views/CandidatesView';
import { ChannelsView } from './views/ChannelsView';
import { ClipEditorView } from './views/ClipEditorView';
import { ColabMcpView } from './views/ColabMcpView';
import { DashboardView } from './views/DashboardView';
import { DiscoverView } from './views/DiscoverView';
import { ExportedClipsView } from './views/ExportedClipsView';
import { HookTimelineView } from './views/HookTimelineView';
import { LibraryView } from './views/LibraryView';
import { ModelManagerView } from './views/ModelManagerView';
import { ReviewPipelineView } from './views/ReviewPipelineView';
import { SettingsView } from './views/SettingsView';
import { StoryStudioView } from './views/StoryStudioView';
import { TranscriptStudioView } from './views/TranscriptStudioView';
import { ViralMonetizeView } from './views/ViralMonetizeView';

export default function App() {
  return (
    <BrowserRouter>
      <StudioProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<DashboardView />} />
            <Route path="/agent" element={<AgentChatView />} />
            <Route path="/discover" element={<DiscoverView />} />
            <Route path="/hook-timeline" element={<HookTimelineView />} />
            <Route path="/pipeline" element={<ReviewPipelineView />} />
            <Route path="/channels" element={<ChannelsView />} />
            <Route path="/library" element={<LibraryView />} />
            <Route path="/transcripts" element={<TranscriptStudioView />} />
            <Route path="/candidates" element={<CandidatesView />} />
            <Route path="/editor" element={<ClipEditorView />} />
            <Route path="/exports" element={<ExportedClipsView />} />
            <Route path="/stories" element={<StoryStudioView />} />
            <Route path="/growth" element={<ViralMonetizeView />} />
            <Route path="/colab" element={<ColabMcpView />} />
            <Route path="/models" element={<ModelManagerView />} />
            <Route path="/connections" element={<ApiConnectionsView />} />
            <Route path="/settings" element={<SettingsView />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </StudioProvider>
    </BrowserRouter>
  );
}
