import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useAccount, useSwitchChain } from 'wagmi';
import { ethers } from 'ethers';
import { sepolia } from 'wagmi/chains';
import { ABI, CONTRACT_ADDRESS, RPC_URL, betLabel, didWin, isRed, readContract, resultColor, shorten } from './contract.js';

const BET_TYPES = [
  { id: 0, name: 'Red', descriptor: '1 : 1', className: 'choice-red' },
  { id: 1, name: 'Black', descriptor: '1 : 1', className: 'choice-black' },
  { id: 2, name: 'Odd', descriptor: '1 : 1', className: 'choice-neutral' },
  { id: 3, name: 'Even', descriptor: '1 : 1', className: 'choice-neutral' },
  { id: 4, name: 'Exact number', descriptor: '35 : 1', className: 'choice-gold' },
];

function money(error) {
  const text = error?.shortMessage || error?.reason || error?.message || 'Transaction failed';
  return text.replace(/\s*\(action=.*$/s, '').slice(0, 180);
}

function Wheel({ result, pending }) {
  return (
    <div className={`wheel-wrap ${pending ? 'wheel-pending' : ''}`}>
      <div className="wheel-marker" />
      <div className="roulette-wheel">
        <div className="wheel-inner">
          <div className="wheel-center">
            <span className="wheel-eyebrow">{pending ? 'AWAITING VRF' : result === null ? 'EUROPEAN' : 'LAST RESULT'}</span>
            <strong className={result === null ? '' : `number-${resultColor(result)}`}>{pending ? '···' : result === null ? '37' : result}</strong>
            <span className="wheel-subtext">{pending ? 'Chainlink verifying' : result === null ? 'numbers · 0–36' : result === 0 ? 'ZERO' : resultColor(result).toUpperCase()}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { address, isConnected, connector, chainId } = useAccount();
  const { switchChain } = useSwitchChain();
  const [balance, setBalance] = useState(null);
  const [claimed, setClaimed] = useState(false);
  const [betType, setBetType] = useState(0);
  const [chosenNumber, setChosenNumber] = useState(17);
  const [amount, setAmount] = useState(25);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [entries, setEntries] = useState([]);
  const [lastResult, setLastResult] = useState(null);
  const [latestBetId, setLatestBetId] = useState(null);
  const [lastTx, setLastTx] = useState('');
  const wrongChain = isConnected && chainId !== sepolia.id;

  const refresh = useCallback(async () => {
    if (!address || !isConnected) {
      setBalance(null);
      setClaimed(false);
      setEntries([]);
      setLatestBetId(null);
      setLastResult(null);
      return;
    }
    const [rawBalance, hasClaimed, total] = await Promise.all([
      readContract.balances(address),
      readContract.hasClaimed(address),
      readContract.nextBetId(),
    ]);
    setBalance(Number(rawBalance));
    setClaimed(hasClaimed);
    const totalNumber = Number(total);
    const start = Math.max(0, totalNumber - 30);
    const ids = Array.from({ length: totalNumber - start }, (_, i) => totalNumber - i - 1);
    const records = await Promise.all(ids.map(async (id) => {
      try {
        const b = await readContract.bets(id);
        if (b.player.toLowerCase() !== address.toLowerCase() || !b.exists) return null;
        const settled = Boolean(b.settled);
        const result = settled ? Number(await readContract.betResults(id)) : null;
        return {
          id,
          kind: Number(b.betType),
          chosen: Number(b.chosenNumber),
          amount: Number(b.amount),
          settled,
          result,
        };
      } catch {
        return null;
      }
    }));
    const myEntries = records.filter(Boolean).slice(0, 8);
    setEntries(myEntries);
    if (myEntries.length) {
      setLatestBetId(myEntries[0].id);
      const latestSettled = myEntries.find((e) => e.settled);
      if (latestSettled) setLastResult(latestSettled.result);
    } else {
      setLatestBetId(null);
      setLastResult(null);
    }
  }, [address, isConnected]);

  useEffect(() => {
    refresh().catch((e) => setError(`Couldn't load on-chain data: ${money(e)}`));
    if (!address || !isConnected) return;
    const interval = setInterval(() => refresh().catch(() => {}), 9000);
    return () => clearInterval(interval);
  }, [address, isConnected, refresh]);

  const getSignerContract = useCallback(async () => {
    if (!connector) throw new Error('Connect your wallet first.');
    if (chainId !== sepolia.id) throw new Error('Switch your wallet to Ethereum Sepolia.');
    const walletProvider = await connector.getProvider();
    if (!walletProvider) throw new Error('Wallet provider unavailable.');
    const browserProvider = new ethers.BrowserProvider(walletProvider);
    const signer = await browserProvider.getSigner();
    return new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
  }, [chainId, connector]);

  const transact = useCallback(async (type) => {
    setBusy(type);
    setError('');
    setNotice('');
    setLastTx('');
    try {
      const contract = await getSignerContract();
      if (type === 'claim') {
        const tx = await contract.claim_chips();
        setNotice('Claim transaction sent. Confirming on Sepolia…');
        setLastTx(tx.hash);
        const receipt = await tx.wait();
        if (receipt?.status !== 1) throw new Error('Chip claim reverted.');
        setNotice('1,000 virtual chips claimed successfully.');
      } else {
        const tx = await contract.placeBet(betType, betType === 4 ? chosenNumber : 0, amount);
        setLastTx(tx.hash);
        setNotice('Bet submitted. Waiting for transaction confirmation…');
        const receipt = await tx.wait();
        if (receipt?.status !== 1) throw new Error('Bet transaction reverted.');
        const betEvent = receipt.logs.map((log) => {
          try { return contract.interface.parseLog(log); } catch { return null; }
        }).find((parsed) => parsed?.name === 'BetPlaced');
        if (betEvent) setLatestBetId(Number(betEvent.args.betId));
        setNotice('Bet recorded on Sepolia. Chainlink VRF settlement may take time and requires sufficient subscription funding.');
      }
      await refresh();
    } catch (e) {
      setError(money(e));
    } finally {
      setBusy('');
    }
  }, [amount, betType, chosenNumber, getSignerContract, refresh]);

  const latest = entries[0];
  const pending = useMemo(() => entries.some((e) => !e.settled), [entries]);
  const validAmount = Number.isInteger(Number(amount)) && amount >= 1 && amount <= 100 && (balance === null || amount <= balance);

  return (
    <div className="page">
      <div className="ambient ambient-a" /><div className="ambient ambient-b" />
      <header className="topbar">
        <div className="brand"><div className="brand-icon">✦</div><div>ROULETTE<span>DAO</span><small>ON-CHAIN CASINO · VIRTUAL CHIPS</small></div></div>
        <div className="header-actions"><span className="network-pill"><span className="status-dot" /> Ethereum Sepolia</span><ConnectButton accountStatus="address" chainStatus="none" showBalance={false} /></div>
      </header>

      <main className="main">
        <div className="hero">
          <div><div className="overline"><span className="line" /> PROVABLY RANDOM. PURELY FOR FUN.</div><h1>Fortune favors<br /><em>the fearless.</em></h1><p>Place your bet on the Ethereum testnet. Every spin is recorded on-chain and resolved with Chainlink VRF.</p></div>
          <div className="hero-stat"><span>THE HOUSE RULES</span><strong>00<span> / </span>36</strong><small>European roulette · single zero</small></div>
        </div>

        <div className="dashboard">
          <section className="game-panel panel">
            <div className="panel-top"><div><span className="eyebrow">THE TABLE</span><h2>Place your bet</h2></div><span className="table-id">TABLE 001 <span>●</span> LIVE ON SEPOLIA</span></div>
            <div className="wheel-section"><Wheel result={lastResult} pending={pending} /><div className="wheel-caption">{pending ? `Bet #${latestBetId ?? '—'} awaiting verifiable randomness` : lastResult !== null ? `Last settled number: ${lastResult}` : 'Place a wager to begin'}</div></div>
            <div className="control-label"><span>01 <strong>CHOOSE YOUR BET</strong></span><span>European rules</span></div>
            <div className="choice-grid">{BET_TYPES.map((item) => <button type="button" key={item.id} className={`choice ${item.className} ${betType === item.id ? 'selected' : ''}`} onClick={() => setBetType(item.id)}><span className="choice-check">{betType === item.id ? '✓' : ''}</span><strong>{item.name}</strong><small>{item.descriptor} payout</small></button>)}</div>
            {betType === 4 && <div className="number-control"><label htmlFor="number-choice">Your number</label><div className="number-picker"><button type="button" onClick={() => setChosenNumber((n) => Math.max(0, n - 1))}>−</button><input id="number-choice" type="number" min="0" max="36" value={chosenNumber} onChange={(e) => setChosenNumber(Math.max(0, Math.min(36, Number(e.target.value) || 0)))} /><button type="button" onClick={() => setChosenNumber((n) => Math.min(36, n + 1))}>+</button></div></div>}
            <div className="control-label wager-label"><span>02 <strong>SET YOUR STAKE</strong></span><span>Max. 100 chips per bet</span></div>
            <div className="amount-bar"><div><small>BET AMOUNT</small><div className="amount-entry"><input type="number" min="1" max="100" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /><span>CHIPS</span></div></div><div className="quick-amounts">{[10, 25, 50, 100].map((n) => <button type="button" key={n} className={amount === n ? 'active' : ''} onClick={() => setAmount(n)}>{n}</button>)}</div></div>
            {!isConnected ? <div className="inline-hint">Connect your wallet above to play.</div> : wrongChain ? <button className="main-action" onClick={() => switchChain({ chainId: sepolia.id })}>Switch to Sepolia ↗</button> : <button className="main-action" disabled={Boolean(busy) || !claimed || !validAmount} onClick={() => transact('bet')}>{busy === 'bet' ? 'CONFIRMING BET…' : !claimed ? 'CLAIM CHIPS TO START' : `PLACE ${amount || 0} CHIP BET`} <span>↗</span></button>}
            <div className="disclaimer">♢ No real-money wagering. Testnet ETH pays transaction fees; virtual chips cannot be redeemed.</div>
          </section>

          <aside className="sidebar">
            <section className="panel wallet-panel"><div className="panel-heading"><span className="eyebrow">YOUR WALLET</span><span className="gold-spark">✦</span></div><div className="balance-label">AVAILABLE CHIPS</div><div className="balance-number">{isConnected ? balance === null ? '···' : balance.toLocaleString() : '—'}<span> ◆</span></div><div className="wallet-line">{address ? shorten(address) : 'Not connected'} <span>{isConnected ? '● CONNECTED' : '○ DISCONNECTED'}</span></div><div className="wallet-divider" /><button className="claim-button" disabled={!isConnected || wrongChain || claimed || Boolean(busy)} onClick={() => transact('claim')}>{!isConnected ? 'Connect to claim' : claimed ? '✓ Starting chips claimed' : busy === 'claim' ? 'Claiming chips…' : 'Claim 1,000 free chips →'}</button><small className="wallet-footnote">One free claim per wallet address</small></section>
            <section className="panel stats-panel"><span className="eyebrow">PAYOUT GUIDE</span><div className="stat-row"><div><span className="red-diamond">◆</span> Red / Black / Odd / Even</div><strong>2×</strong></div><div className="stat-row"><div><span className="gold-diamond">◆</span> Exact number</div><strong>36×</strong></div><p>Zero loses all non-number bets. Payout multipliers include your original stake.</p></section>
            <section className="panel history-panel"><div className="panel-heading"><div><span className="eyebrow">ON-CHAIN ACTIVITY</span><h3>Your bets</h3></div><button className="refresh-btn" title="Refresh on-chain data" onClick={() => refresh().catch((e) => setError(money(e)))}>↻</button></div>{!isConnected ? <div className="empty-history">Connect your wallet to see your bets.</div> : !entries.length ? <div className="empty-history">No bets yet. The table is yours.</div> : entries.map((e) => <div className="history-row" key={e.id}><div className="history-result">{e.settled ? <span className={`result-pill ${resultColor(e.result)}`}>{e.result}</span> : <span className="result-pill pending">···</span>}</div><div className="history-copy"><strong>#{e.id} · {betLabel(e.kind, e.chosen)}</strong><small>{e.amount} chips</small></div><div className={`history-state ${e.settled ? didWin(e.kind, e.chosen, e.result) ? 'win' : 'loss' : 'waiting'}`}>{e.settled ? didWin(e.kind, e.chosen, e.result) ? 'WIN' : 'LOSS' : 'PENDING'}</div></div>)}<a className="external-link" href={`https://sepolia.etherscan.io/address/${CONTRACT_ADDRESS}`} target="_blank" rel="noreferrer">View contract on Etherscan ↗</a></section>
          </aside>
        </div>
        {(notice || error) && <div className={`toast ${error ? 'toast-error' : ''}`} role="status"><span>{error || notice}</span><button onClick={() => { setNotice(''); setError(''); }}>×</button>{lastTx && <a href={`https://sepolia.etherscan.io/tx/${lastTx}`} target="_blank" rel="noreferrer">View transaction ↗</a>}</div>}
        <footer><div>✦ ROULETTEDAO <span>Built with Solidity, Chainlink VRF, RainbowKit & ethers.js</span></div><a href={`https://sepolia.etherscan.io/address/${CONTRACT_ADDRESS}`} target="_blank" rel="noreferrer">CONTRACT {shorten(CONTRACT_ADDRESS)} ↗</a></footer>
      </main>
    </div>
  );
}
