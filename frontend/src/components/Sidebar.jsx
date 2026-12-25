import { useEffect, useRef } from "react";
import { Api } from "../api/client";

export default function Sidebar({ activeView, navigate, onHome, username, themeButton, onLogout }) {
  const drawer = useRef(null);
  useEffect(() => {
    const desktop = matchMedia("(min-width: 761px)");
    const resize = () => { if (desktop.matches) drawer.current?.close(); };
    desktop.addEventListener("change", resize);
    return () => desktop.removeEventListener("change", resize);
  }, []);
  function choose(action) {
    drawer.current?.close();
    action();
  }
  const links = ["Sessions", "Progress", "Meals", "Body"];
  if (Api.isAdmin()) links.push("Admin");
  const contents = <>
    <div className="brand-header"><span className="brand-barbell" aria-hidden="true" />
      <button className="brand-title brand-home" onClick={() => choose(onHome)}>NextRep</button>
    </div>
    {username && <div className="user-badge"><span aria-hidden="true">{Api.getSticker()}</span><bdi>{username}</bdi></div>}
    <nav aria-label="Main navigation">{links.map(label => {
      const view = label.toLowerCase() + "-panel";
      const current = activeView === view || (label === "Sessions" && activeView === "session-detail-panel");
      return <button key={view} aria-current={current ? "page" : undefined}
        className={"nav-btn" + (current ? " active" : "")} onClick={() => choose(() => navigate(view))}>{label}</button>;
    })}</nav>
    <div className="sidebar-account">{themeButton}<button className="btn-secondary" onClick={() => choose(onLogout)}>Logout</button></div>
  </>;
  return <>
    <aside className="app-sidebar">{contents}</aside>
    <button className="sidebar-launch btn-secondary" aria-haspopup="dialog" onClick={() => drawer.current.showModal()}>☰ Menu</button>
    <dialog ref={drawer} className="sidebar-drawer" aria-label="Navigation menu"
      onClick={event => {if (event.target === drawer.current && event.clientX > drawer.current.getBoundingClientRect().right) drawer.current.close();}}>
      <button className="btn-secondary" onClick={() => drawer.current.close()}>Close menu</button>
      {contents}
    </dialog>
  </>;
}
