import { DocScreen } from '@/components/doc-screen';
import { useLanguage } from '@/context/LanguageContext';
import { LEGAL } from '@/i18n/legal';

export default function PrivacyScreen() {
  const { lang } = useLanguage();
  return <DocScreen sections={LEGAL[lang].privacy} />;
}
