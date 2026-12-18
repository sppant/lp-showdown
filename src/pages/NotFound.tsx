import { Link } from 'react-router-dom';
import { Section } from '@/components/StateBlocks';

export default function NotFound() {
  return (
    <Section className="py-28">
      <p className="label text-blood-bright">404</p>
      <h1 className="display mt-3 text-7xl sm:text-9xl">Track not found.</h1>
      <Link to="/" className="btn-red mt-10">Back to today’s battle</Link>
    </Section>
  );
}
