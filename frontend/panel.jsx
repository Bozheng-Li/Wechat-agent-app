import React, { useState } from 'react';
import { Glyph } from './components/glyph.jsx';
import { tokenCss } from './styles/tokens.mjs';
import { foundationCss } from './styles/foundation.mjs';
import { layoutCss } from './styles/layout.mjs';

// The root component that wraps the entire application panel, ensuring all
// required design tokens and layout foundations are applied consistently.
export function WechatPanel({ connection, catalog }) {
  const [active, setActive] = useState('overview');
  const [navExpanded, setNavExpanded] = useState(false);

  const toggleNav = () => setNavExpanded(!navExpanded);

  return (
    <div className="wa-panel">
      <style>{tokenCss}</style>
      <style>{foundationCss}</style>
      <style>{layoutCss}</style>
      <div className="wa-shell">
        <nav className="wa-nav" data-expanded={navExpanded}>
          <div className="wa-brand">
            <div className="wa-brand-mark"><Glyph name="chat" size={17} /></div>
            <div>
              <strong>微信 Agent</strong>
              <small>智能辅助</small>
            </div>
          </div>
          <button className="wa-nav-mobile" onClick={toggleNav}>
            <Glyph name="menu" size={15} /> 导航
          </button>
          <div className="wa-nav-list">
            <div className="wa-nav-group">
              <div className="wa-nav-label">首页</div>
              <NavButton id="overview" active={active} onClick={() => setActive('overview')} icon="grid">概览</NavButton>
            </div>
            <div className="wa-nav-group">
              <div className="wa-nav-label">数据</div>
              <NavButton id="trace" active={active} onClick={() => setActive('trace')} icon="model">轨迹图谱</NavButton>
              <NavButton id="memory" active={active} onClick={() => setActive('memory')} icon="memory">记忆库</NavButton>
            </div>
            <div className="wa-nav-group">
              <div className="wa-nav-label">设置</div>
              <NavButton id="settings" active={active} onClick={() => setActive('settings')} icon="settings">系统配置</NavButton>
            </div>
          </div>
          <div className="wa-nav-footer">
            <div className="wa-status-line"><Glyph name="shield" className="is-online" size={13} /> 系统安全就绪</div>
            <span>v0.9.4-alpha</span>
          </div>
        </nav>
        <main className="wa-workspace">
          <div className="wa-workspace-chrome">
            <div className="wa-breadcrumb">
              <span>控制台</span>
              <span className="wa-breadcrumb-divider">/</span>
              <span>{active === 'overview' ? '概览' : active === 'trace' ? '轨迹图谱' : active === 'memory' ? '记忆库' : '设置'}</span>
            </div>
            <div className="wa-chrome-status">
              <Glyph name="person" size={12} /> 已连接账号
            </div>
          </div>
          <div className="wa-page-stage">
            {active === 'overview' && <OverviewPage />}
          </div>
        </main>
      </div>
    </div>
  );
}

function NavButton({ children, id, active, onClick, icon }) {
  return (
    <button className="wa-nav-button" aria-current={active === id ? 'page' : undefined} onClick={onClick}>
      <Glyph name={icon} /> {children}
    </button>
  );
}

function OverviewPage() {
  return (
    <div className="wa-overview-stack">
      <div className="wa-account-card" data-connected="true">
        <div className="wa-account-main">
          <div className="wa-account-top">
            <div className="wa-account-avatar"><Glyph name="person" size={24} /></div>
            <div>
              <div className="wa-account-name">示例用户</div>
              <div className="wa-mono">ID: wx_9876543210</div>
            </div>
          </div>
          <div className="wa-account-actions">
            <button className="wa-button wa-primary">查看会话</button>
          </div>
        </div>
      </div>
      <div className="wa-overview-body">
        <div className="wa-overview-status">
          <div className="wa-card-heading">
            <h2>运行概览</h2>
          </div>
          <div className="wa-stat-grid">
            <div className="wa-stat" data-active="true">
              <div className="wa-stat-label">今日处理</div>
              <div className="wa-stat-number">128</div>
              <div className="wa-stat-detail">较昨日提升 14%</div>
            </div>
            <div className="wa-stat">
              <div className="wa-stat-label">任务队列</div>
              <div className="wa-stat-number">3</div>
              <div className="wa-stat-detail">正等待处理</div>
            </div>
            <div className="wa-stat">
              <div className="wa-stat-label">记忆存储</div>
              <div className="wa-stat-number">98%</div>
              <div className="wa-stat-detail">已用空间 4.2GB</div>
            </div>
          </div>
        </div>
        <div className="wa-overview-summary">
          <div className="wa-card-heading">
            <h2>配置快捷入口</h2>
          </div>
          <div className="wa-overview-config-grid">
            <button className="wa-summary-item">
              <Glyph name="folder" />
              <div>
                <div className="wa-summary-value">日志存档目录</div>
                <div className="wa-help">E:\logs\wechat\arch...</div>
              </div>
              <Glyph name="arrow" className="wa-summary-arrow" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
