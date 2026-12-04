import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Footer, Header } from "./components";
function ReturnToRepoMind() {
  useEffect(() => { window.location.replace("/"); }, []);
  return null;
}
import DocsPage from "./pages/DocsPage";
import GuidePage from "./pages/GuidePage";
import ChangelogPage from "./pages/ChangelogPage";
import BlogPage from "./pages/BlogPage";

const routeMeta: Record<string, { title: string; description: string }> = {
  "/": {
    title: "Taste Skill | The design skill for AI coding agents",
    description: "Taste Skill gives your agent design references, imagery and rules for avoiding generic layouts. It checks the result in a browser.",
  },
  "/docs": {
    title: "Documentation | Taste Skill",
    description: "Install Taste Skill and see how a build runs, what the browser inspector checks, and how pictures are found and credited.",
  },
  "/guide": {
    title: "Prompt Guide | Taste Skill",
    description: "How to brief Taste Skill in Claude Code, Codex and Cursor, with prompts for pages, redesigns and app screens.",
  },
  "/changelog": {
    title: "Changelog | Taste Skill",
    description: "Release notes for design-taste-frontend, newest first.",
  },
  "/blog": {
    title: "Blog | Taste Skill",
    description: "Notes and threads from LexnLin on Taste Skill, frontend craft, and agent workflows.",
  },
};

export default function App() {
  const location = useLocation();
  const meta = routeMeta[location.pathname] ?? routeMeta["/"];

  useEffect(() => {
    document.title = meta.title;
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = meta.description;
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content =
      location.pathname === "/" ? "#140a05" : "#f8f4ee";
  }, [location.pathname, meta]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);

  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<ReturnToRepoMind />} />
        <Route path="/docs" element={<DocsPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/changelog" element={<ChangelogPage />} />
        <Route path="/blog" element={<BlogPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Footer />
    </>
  );
}
