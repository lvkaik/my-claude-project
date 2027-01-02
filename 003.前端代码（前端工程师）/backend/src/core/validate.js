/**
 * 入参校验（纯函数，不碰 DB / 网络）。
 *
 * 规则与前端 core/auth.js 的 RULES 保持一致，避免两边报错文案不一样。
 * 服务端是最终裁决者：前端校验只是提前给反馈，不能替代这里。
 */

export const RULES = {
  usernameMax: 20,
  passwordMin: 8,
  passwordMax: 64,
};

/** 控制字符会破坏日志与页面显示，直接拒掉 */
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

/**
 * @returns {string|null} 出错原因，通过则返回 null
 */
export function validateUsername(value) {
  const v = String(value ?? '').trim();
  if (!v) return '请输入用户名';
  if (v.length > RULES.usernameMax) return `用户名最多 ${RULES.usernameMax} 个字符`;
  if (CONTROL_CHARS.test(v)) return '用户名不能包含控制字符';
  return null;
}

/**
 * @returns {string|null}
 */
export function validatePassword(value) {
  const v = String(value ?? '');
  if (!v) return '请输入密码';
  if (v.length < RULES.passwordMin) return `密码至少 ${RULES.passwordMin} 位`;
  if (v.length > RULES.passwordMax) return `密码最多 ${RULES.passwordMax} 位`;
  return null;
}

/**
 * 两次输入是否一致。
 * @returns {string|null}
 */
export function validateConfirmation(password, confirm) {
  if (password !== confirm) return '两次输入的密码不一致';
  return null;
}

/** 恢复码必须是 16 位 */
export function validateRecoveryCode(value) {
  const v = String(value ?? '').replace(/[^A-Za-z0-9]/g, '');
  if (!v) return '请输入恢复码';
  if (v.length !== 16) return '恢复码应为 16 位，请检查是否抄全';
  return null;
}
