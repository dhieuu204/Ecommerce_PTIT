import { Fragment } from 'react';
import { Link } from 'react-router';
import { usePolicyValues } from '@/hooks/use-policy-values';
import { fillVariables, parseRichText, type Inline } from '@/lib/rich-text';
import { cn } from '@/lib/utils';

const LINK = 'font-medium text-navy underline-offset-2 hover:underline';

function Inlines({ items }: { items: Inline[] }) {
  return items.map((x, i) => {
    if (x.kind === 'bold') {
      return (
        <strong key={i} className="font-semibold text-charcoal">
          {x.text}
        </strong>
      );
    }
    if (x.kind === 'link') {
      return x.href.startsWith('/') ? (
        <Link key={i} to={x.href} className={LINK}>
          {x.text}
        </Link>
      ) : (
        <a key={i} href={x.href} target="_blank" rel="noreferrer noopener" className={LINK}>
          {x.text}
        </a>
      );
    }
    return <Fragment key={i}>{x.text}</Fragment>;
  });
}

/** Nội dung admin soạn (trang nội dung, khối chữ): định dạng đơn giản, không chạy HTML */
export function RichText({ text, className }: { text: string; className?: string }) {
  const values = usePolicyValues();
  return (
    <div className={cn('space-y-3 text-sm leading-relaxed break-words text-ink', className)}>
      {parseRichText(fillVariables(text, values)).map((b, i) => {
        switch (b.kind) {
          case 'h2':
            return (
              <h2
                key={i}
                className="pt-3 text-base font-bold tracking-tight text-charcoal first:pt-0"
              >
                <Inlines items={b.inlines} />
              </h2>
            );
          case 'h3':
            return (
              <h3 key={i} className="pt-1 font-semibold text-charcoal first:pt-0">
                <Inlines items={b.inlines} />
              </h3>
            );
          case 'ul':
          case 'ol': {
            const List = b.kind;
            return (
              <List
                key={i}
                className={cn('space-y-1.5 pl-5', b.kind === 'ul' ? 'list-disc' : 'list-decimal')}
              >
                {b.items.map((item, j) => (
                  <li key={j}>
                    <Inlines items={item} />
                  </li>
                ))}
              </List>
            );
          }
          default:
            return (
              <p key={i}>
                {b.lines.map((line, j) => (
                  <Fragment key={j}>
                    {j > 0 && <br />}
                    <Inlines items={line} />
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
