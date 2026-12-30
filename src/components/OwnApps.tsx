import React from 'react';
import { getAndroidBridge } from '../utils/androidBridge';
import type { Translations } from '../i18n/translations';

/** 頁面最下面的「相關 App 連結」和「意見回饋」，只在 Android App 內出現。上方留大間距，避免誤點橫幅廣告。 */
export const OwnApps: React.FC<{ t: Translations }> = ({ t }) => {
  const bridge = getAndroidBridge();
  if (!bridge?.openOwnApp) return null;
  // 只放 Google Play 上已公開的；套件名稱也要寫在 AndroidManifest 的 queries 和 LauncherActivity 的 OWN_APPS
  const apps = [
    ['com.bilingo.radio', 'Bilingo Video', t.ownBilingoDesc],
    ['com.edenyang.videojot', t.ownVideoJot, t.ownVideoJotDesc],
    ['com.edenyang.engtools', t.ownEngineer, t.ownEngineerDesc],
  ];
  return (
    <section className="!mt-16">
      <h2 className="text-xs text-zinc-500 px-1 pb-1">{t.ownApps}</h2>
      {apps.map(([id, name, desc]) => (
        <button
          key={id}
          type="button"
          onClick={() => bridge.openOwnApp?.(id)}
          className="block w-full text-left px-1 py-2.5 border-t border-zinc-800"
        >
          <span className="block text-sm text-zinc-200">{name}</span>
          <span className="block text-xs text-zinc-500">{desc}</span>
        </button>
      ))}
      {bridge.openFeedback && (
        <button
          type="button"
          onClick={() => bridge.openFeedback?.(t.feedbackSubject, t.feedbackBody, t.feedbackCopied)}
          className="block w-full text-left px-1 py-2.5 mt-6 border-t border-zinc-800"
        >
          <span className="block text-sm text-zinc-200">{t.feedback}</span>
          <span className="block text-xs text-zinc-500">{t.feedbackDesc} harrelson.yang@gmail.com</span>
        </button>
      )}
    </section>
  );
};
