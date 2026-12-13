window.__ModuleLoader__.load({
  id: '@lanjer0722/dsh-restart',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const route = '/dsh-restart';
    const tokenPattern = /^[a-f0-9]{64}$/;
    const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '24px', padding: '16px 0' };
    const body = { minWidth: 0 };
    const title = { fontSize: '14px', lineHeight: '20px', color: 'var(--dsw-alias-label-primary)' };
    const description = { marginTop: '4px', fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)' };
    const failure = { marginTop: '4px', fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)' };
    const button = {
      boxSizing: 'border-box',
      display: 'inline-flex',
      flex: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '4px',
      height: '28px',
      padding: '0 10px',
      borderRadius: 'var(--dsw-radius-sm)',
      border: '.5px solid transparent',
      background: 'transparent',
      boxShadow: 'inset 0 0 0 var(--dsh-hairline-width, .5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3))',
      color: 'var(--dsw-alias-label-primary)',
      fontFamily: 'inherit',
      fontSize: '12px',
      lineHeight: '18px',
      cursor: 'pointer'
    };

    const zh = (() => {
      const language = typeof navigator === 'object' && navigator && typeof navigator.language === 'string' ? navigator.language.toLowerCase() : '';
      return language === '' || language.startsWith('zh');
    })();
    const text = zh
      ? {
          title: '重启 DSH',
          description: '关闭并重新启动当前桌面应用；进行中的任务会中断。',
          busyDescription: '正在关闭并重新启动，进行中的任务会中断。',
          action: '立即重启',
          busy: '正在重启…',
          generic: '重启失败。',
          status: '无法读取重启服务状态。',
          token: '重启服务返回了无效的确认令牌。',
          accepted: '重启服务未确认接收请求。',
          failures: {
            FORBIDDEN: '需要 owner 权限。',
            UNSUPPORTED_PLATFORM: '此功能仅支持 Windows 桌面应用。',
            RESTART_PENDING: '重启请求已提交，请稍候。'
          }
        }
      : {
          title: 'Restart DSH',
          description: 'Close and relaunch the current desktop app. Running tasks will be interrupted.',
          busyDescription: 'Closing and relaunching. Running tasks will be interrupted.',
          action: 'Restart now',
          busy: 'Restarting…',
          generic: 'Restart failed.',
          status: 'Could not read the restart service status.',
          token: 'The restart service returned an invalid token.',
          accepted: 'The restart service did not accept the request.',
          failures: {
            FORBIDDEN: 'Owner access is required.',
            UNSUPPORTED_PLATFORM: 'Only the Windows desktop app can be restarted.',
            RESTART_PENDING: 'A restart was already accepted. Please wait.'
          }
        };

    const reason = reply => {
      const code = reply && reply.error && reply.error.code;
      if (typeof code === 'string' && Object.prototype.hasOwnProperty.call(text.failures, code)) return text.failures[code];
      const message = reply && reply.error && typeof reply.error.message === 'string' ? reply.error.message : '';
      return message || text.generic;
    };

    return {
      inject: ['slots', 'connection'],
      apply(ctx) {
        function RestartRow() {
          const [busy, setBusy] = React.useState(false);
          const [problem, setProblem] = React.useState('');
          const restart = async () => {
            setBusy(true);
            setProblem('');
            try {
              const status = await ctx.connection.rpc.call(route, 'status', null);
              if (!status || status.ok !== true) throw new Error(reason(status) || text.status);
              const token = status.value?.token;
              if (typeof token !== 'string' || !tokenPattern.test(token)) throw new Error(text.token);
              const result = await ctx.connection.rpc.call(route, 'restart', { token });
              if (!result || result.ok !== true) throw new Error(reason(result));
              if (result.value?.accepted !== true) throw new Error(text.accepted);
            } catch (failureReason) {
              setBusy(false);
              setProblem(failureReason instanceof Error ? failureReason.message : text.generic);
            }
          };
          return h(
            'div',
            { style: row },
            h(
              'div',
              { style: body },
              h('div', { style: title }, text.title),
              h('div', { style: description }, busy ? text.busyDescription : text.description),
              problem ? h('div', { role: 'alert', style: failure }, problem) : null
            ),
            h('button', { type: 'button', style: button, disabled: busy, onClick: restart }, busy ? text.busy : text.action)
          );
        }

        ctx.slots.inject('settings.general.item', () =>
          ctx.slots.register({ name: 'settings.general.item', id: 'dsh-restart:restart', order: 90, label: text.title }, RestartRow)
        );
      }
    };
  }
});
