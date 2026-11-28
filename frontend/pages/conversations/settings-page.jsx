import { validateNaturalSettings } from "../../../shared/contracts.mjs";
import { initials, peerName, peerType } from "../../shared/conversations.mjs";
import { groupReplyModes } from "../../shared/labels.mjs";
import { naturalPayload } from "../../shared/drafts.mjs";
import { Glyph } from "../../components/glyph.jsx";
import { Button } from "../../components/button.jsx";
import { PageHead, Empty, Notice, Back } from "../../components/page-ui.jsx";
import { Field, FormActions } from "../../components/form-ui.jsx";
import { NaturalChatSettings } from "./natural-settings.jsx";
import { AdminPicker } from '../../components/admin-picker.jsx';

export function ConversationSettings({
  rpc,
  peer,
  draft,
  status,
  blocked,
  busy,
  notice,
  dirty,
  onChange,
  onSave,
  onReset,
  onBack,
  onNavigate,
  onRecords,
  onRevoke,
  onResumeNatural,
}) {
  if (!peer || !draft) return <Empty title="选择一个会话" description="从会话授权中打开会话设置。" />;
  const group = peerType(peer) === 'group',
    minimum = Number(draft.minMessages),
    maximum = Number(draft.maxMessages),
    fixed = Number(draft.fixedMessages);
  const rangeInvalid =
    group &&
    (draft.intervalMode === 'fixed'
      ? !Number.isInteger(fixed) || fixed < 1 || fixed > 100
      : !Number.isInteger(minimum) || !Number.isInteger(maximum) || minimum < 1 || maximum > 100 || minimum > maximum);
  const memorySize = draft.memoryWindowChars.trim() === '' ? null : Number(draft.memoryWindowChars);
  let naturalError = '';
  if (group && draft.mode === 'natural') {
    try {
      validateNaturalSettings(naturalPayload(draft.natural));
    } catch (error) {
      naturalError = error.message;
    }
  }
  const invalid =
    rangeInvalid ||
    !!naturalError ||
    (memorySize !== null && (!Number.isSafeInteger(memorySize) || memorySize < 1000));
  const names = [status.persona?.name || '微信助手', ...(status.persona?.aliases || [])].join('、');
  return (
    <>
      <Back label="返回会话授权" onClick={onBack} />
      <PageHead icon="chat" title="会话设置" description="为这个会话配置参与方式、记忆和定时任务，助手设定全局共用。">
        <Button icon="history" onClick={() => onRecords(peer)}>
          查看处理记录
        </Button>
      </PageHead>
      <Notice notice={notice} area="conversation" />
      <div className="wa-content-narrow wa-conversation-settings">
        <form
          className="wa-settings-document"
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
        >
          <div className="wa-conversation-identity">
            <div className="wa-detail-title">
              <div className={'wa-session-avatar ' + (group ? 'is-group' : '')}>{initials(peerName(peer))}</div>
              <div>
                <h2>{peerName(peer)}</h2>
                <p className="wa-muted">{group ? '群聊' : '私聊'}</p>
              </div>
            </div>
            <span className="wa-badge">{peer.authorized ? '已授权' : '仅保留历史'}</span>
          </div>
          <div className="wa-subsection wa-conversation-persona-link" data-testid="conversation-global-persona">
            <div><h2>全局助手</h2>
            <p className="wa-help">{status.persona?.name || '微信助手'} · 名字、唤醒词和设定由所有会话共用。</p></div>
            <Button quiet icon="link" className="wa-chain-link" data-testid="edit-global-persona" onClick={() => onNavigate('persona', 'conversation')}>
              <span>编辑全局助手设定</span><Glyph name="arrow" className="wa-chain-arrow" />
            </Button>
          </div>
          {group ? (
            <>
              <fieldset className="wa-field wa-mode-fieldset">
                <legend className="wa-field-label">回复模式</legend>
                <div className="wa-radio-list" role="radiogroup" aria-label="群聊回复模式">
                  {groupReplyModes.map(([value, label, description]) => (
                    <label key={value} className="wa-mode-option">
                      <input
                        type="radio"
                        name="wa-group-mode"
                        value={value}
                        checked={draft.mode === value}
                        disabled={blocked || !peer.authorized}
                        onChange={() => onChange({ ...draft, mode: value })}
                      />
                      <span>
                        <strong>{label}</strong>
                        <small>{description}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {draft.mode !== 'default' && (
                <div className="wa-note-box">
                  <p>
                    {dirty ? '保存后识别：' : '当前识别：'}
                    <strong>{names || '请在全局助手中填写名字'}</strong>
                  </p>
                </div>
              )}
              {peer.config?.mode === 'participate' && draft.mode === 'natural' && (
                <p className="wa-note-box" data-testid="participation-migration">
                  当前仍使用旧版按消息参与。保存后转换为统一参与设置，保留已存条数和时间参数，开始应用已保存的活跃时段与发言间隔（可在“时间设置”调整）。
                  冷场开口与连续接话默认关闭；只有勾选并保存才会获得这些机会。
                </p>
              )}
              {draft.mode === 'natural' && (
                <NaturalChatSettings
                  draft={draft.natural}
                  blocked={blocked}
                  onChange={(natural) => onChange({ ...draft, natural })}
                  status={['participate', 'natural'].includes(peer.config?.mode) ? peer.naturalStatus : null}
                  error={naturalError}
                  onResume={onResumeNatural}
                />
              )}
              {draft.mode === 'natural' && draft.natural.messageEnabled && (
                <div className="wa-note-box">
                  <p>
                    <strong>每个群独立计数</strong>
                  </p>
                  <p>
                    普通新消息按条数累计。有人直接点名时立即回应，并重新开始主动参与计数。
                    达到条数只提供判断机会，不保证发言；与已开启的冷场机会合并。
                  </p>
                  <Field
                    label="新消息参与频次"
                    help={
                      draft.mode === 'natural'
                        ? '与时间检查共用一次参与判断和发言冷却；同时达到条件时合并，不额外发送两条。'
                        : undefined
                    }
                  >
                    <select
                      className="wa-select"
                      aria-label="主动参与间隔模式"
                      value={draft.intervalMode}
                      disabled={blocked}
                      onChange={(event) => onChange({ ...draft, intervalMode: event.target.value })}
                    >
                      <option value="random">在消息条数区间内随机</option>
                      <option value="fixed">固定消息条数</option>
                    </select>
                  </Field>
                  <div className="wa-number-range">
                    <span>每</span>
                    {draft.intervalMode === 'fixed' ? (
                      <input
                        className="wa-input"
                        aria-label="主动参与固定消息数"
                        type="number"
                        min="1"
                        max="100"
                        step="1"
                        value={draft.fixedMessages}
                        disabled={blocked}
                        onChange={(event) => onChange({ ...draft, fixedMessages: event.target.value })}
                      />
                    ) : (
                      <>
                        <input
                          className="wa-input"
                          aria-label="主动参与最少消息数"
                          type="number"
                          min="1"
                          max="100"
                          step="1"
                          value={draft.minMessages}
                          disabled={blocked}
                          onChange={(event) => onChange({ ...draft, minMessages: event.target.value })}
                        />
                        <span>—</span>
                        <input
                          className="wa-input"
                          aria-label="主动参与最多消息数"
                          type="number"
                          min="1"
                          max="100"
                          step="1"
                          value={draft.maxMessages}
                          disabled={blocked}
                          onChange={(event) => onChange({ ...draft, maxMessages: event.target.value })}
                        />
                      </>
                    )}
                    <span>条消息判断一次</span>
                  </div>
                  <p className="wa-help">
                    均可设置为 1–100 的整数。
                    {['participate', 'natural'].includes(peer.config?.mode) && peer.progress
                      ? '当前累计 ' + (peer.progress.count || 0) + ' / ' + (peer.progress.target || '待开始') + ' 条。'
                      : ''}
                  </p>
                  {rangeInvalid && <p className="wa-alert">请检查消息条数和区间。</p>}
                </div>
              )}
            </>
          ) : (
            <p className="wa-help">直接处理这个授权联系人的消息，使用此会话自己的记忆。</p>
          )}
          <p className="wa-help">所有聊天回复均可按语境自主选用表情包，不是参与群聊专属；不按概率强制使用，判断不参与时也不会发送已选表情。</p>
          <div className="wa-subsection wa-conversation-permissions">
            <h2>会话管理员与远程查询</h2>
            <label className="wa-check-label"><input id="wa-remote-enabled" type="checkbox" checked={draft.remoteEnabled}
              disabled={blocked || !peer.authorized} onChange={event => onChange({ ...draft, remoteEnabled: event.target.checked })} />允许此会话远程查询</label>
            <p className="wa-help">开启后，全局管理员和本会话管理员可查询电脑状态。全局管理员：{status.remote?.globalAdminIds?.length || 0} 位。</p>
            {!draft.remoteEnabled && (draft.adminIds.length || status.remote?.globalAdminIds?.length) > 0 &&
              <p className="wa-help" role="status">已选管理员，但此会话的远程查询仍关闭；开启上方开关并保存后才能查询。</p>}
            {group && <p className="wa-help">群聊查询结果会发送到这个群；请确认群成员可以查看这些信息。</p>}
            <AdminPicker rpc={rpc} accountId={status.account?.id} peer={peer} value={draft.adminIds}
              label="会话管理员" disabled={blocked || !!busy || !peer.authorized} onChange={ids => onChange({ ...draft, adminIds: ids })} />
          </div>
          <div className="wa-subsection">
            <h2>会话记忆</h2>
            <Field
              label="记忆读取"
              id="wa-memory-mode"
              help="自动读取只带入与本轮相关的记忆；按需模式由 Agent 在提及往事、偏好或约定时查阅。近期对话仍用于接话，全局备注每轮提供共同背景与明确约定。"
            >
              <select
                className="wa-select"
                id="wa-memory-mode"
                value={draft.memoryMode}
                disabled={blocked}
                onChange={(event) => onChange({ ...draft, memoryMode: event.target.value })}
              >
                <option value="always">自动筛选相关记忆</option>
                <option value="on-demand">按需读取</option>
              </select>
            </Field>
            <Field
              label="记忆窗口字符数"
              id="wa-memory-window"
              help={
                '留空使用默认 ' +
                (status.memory?.windowChars || 100000) +
                ' 字符；至少 1000 字符，用于保存与整理记忆，不代表每轮全部读取。满窗口后台压缩，原文快照保留。'
              }
            >
              <input
                className="wa-input"
                id="wa-memory-window"
                aria-label="此会话记忆窗口字符数"
                type="number"
                min="1000"
                step="1"
                value={draft.memoryWindowChars}
                disabled={blocked}
                placeholder="跟随记忆库默认窗口"
                onChange={(event) => onChange({ ...draft, memoryWindowChars: event.target.value })}
              />
            </Field>
            <Button quiet icon="link" className="wa-chain-link" onClick={() => onNavigate('memory', 'conversation')}>
              <span>查看这个会话的记忆</span><Glyph name="arrow" className="wa-chain-arrow" />
            </Button>
          </div>
          <div className="wa-subsection">
            <h2>会话定时任务</h2>
            <label className="wa-check-row">
              <input
                type="checkbox"
                aria-label="允许会话创建定时任务"
                checked={draft.allowChatTasks}
                disabled={blocked}
                onChange={(event) => onChange({ ...draft, allowChatTasks: event.target.checked })}
              />
              <span>允许在聊天中安排提醒和定时任务</span>
            </label>
            <p className="wa-help">例如“小胖，一分钟后提醒我吃饭”。任务绑定当前会话和创建者，并在定时任务页显示。</p>
            <Button quiet icon="link" className="wa-chain-link" onClick={() => onNavigate('tasks', 'conversation')}>
              <span>查看或添加定时任务</span><Glyph name="arrow" className="wa-chain-arrow" />
            </Button>
          </div>
          <details className="wa-subsection">
            <summary>记录保存位置</summary>
            <p className="wa-help">会话记录由全局工作目录统一管理，按账号和会话分别保存。</p>
            <div className="wa-path-value">{peer.recordsPath || '正在读取保存位置'}</div>
            <Button quiet icon="link" className="wa-chain-link" onClick={() => onNavigate('storage', 'conversation')}>
              <span>查看全局工作目录</span><Glyph name="arrow" className="wa-chain-arrow" />
            </Button>
          </details>
          <FormActions
            dirty={dirty}
            busy={busy === 'conversation.configure'}
            disabled={blocked}
            invalid={invalid || !peer.authorized}
            onReset={onReset}
            label="保存会话设置"
            hint="修改参与方式后重新计数，已有记录和记忆继续保留。"
          />
        </form>
        {peer.authorized && (
          <div className="wa-between wa-section-space">
            <p className="wa-help">撤销授权后停止这个会话的回复和定时发送。</p>
            <Button quiet danger disabled={blocked} onClick={() => onRevoke(peer)}>
              撤销授权
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
