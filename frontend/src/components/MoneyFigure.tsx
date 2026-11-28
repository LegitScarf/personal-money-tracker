import { splitInrPaise } from '../lib/format';

interface MoneyFigureProps {
  paise: number;
  statement?: boolean;
  alwaysShowPaise?: boolean;
  showPlusSign?: boolean;
  className?: string;
}

export function MoneyFigure({
  paise,
  statement = false,
  alwaysShowPaise = false,
  showPlusSign = false,
  className = '',
}: MoneyFigureProps) {
  const parts = splitInrPaise(paise);
  const prefix = parts.sign || (showPlusSign && paise > 0 ? '+' : '');
  const showDecimals = alwaysShowPaise || parts.hasPaise;

  return (
    <span className={`${statement ? 'num-statement' : 'num'} ${className}`.trim()}>
      {prefix}₹{parts.rupees}
      {showDecimals && <span className="num-paise">.{parts.paise}</span>}
    </span>
  );
}
