import { TalkApp } from '@/components/talk-app';
import { MODELS } from '@/src/model-ids';

export default function Page() {
  return <TalkApp models={MODELS} />;
}
