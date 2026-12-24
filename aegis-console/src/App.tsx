import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell } from '@/components/AppShell';
import { ThemeProvider } from '@/components/ThemeProvider';
import { OverviewPage } from '@/pages/OverviewPage';
import { PlaygroundPage } from '@/pages/PlaygroundPage';
import { MonitorPage } from '@/pages/MonitorPage';
import { TraceExplorerPage } from '@/pages/TraceExplorerPage';
import { PolicyPage } from '@/pages/PolicyPage';
import { EvaluationPage } from '@/pages/EvaluationPage';
import { SettingsPage } from '@/pages/SettingsPage';

const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			staleTime: 500
		}
	}
});

export default function App() {
	return (
		<QueryClientProvider client={queryClient}>
			<ThemeProvider>
				<BrowserRouter>
					<AppShell>
						<Routes>
							<Route path="/" element={<OverviewPage />} />
							<Route path="/playground" element={<PlaygroundPage />} />
							<Route path="/monitor" element={<MonitorPage />} />
							<Route path="/trace" element={<TraceExplorerPage />} />
							<Route path="/policy" element={<PolicyPage />} />
							<Route path="/evaluation" element={<EvaluationPage />} />
							<Route path="/settings" element={<SettingsPage />} />
							<Route path="*" element={<Navigate to="/" replace />} />
						</Routes>
					</AppShell>
				</BrowserRouter>
			</ThemeProvider>
		</QueryClientProvider>
	);
}
