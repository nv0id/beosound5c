"""Tests for services/ui_watchdog.py decision logic (no Chromium needed)."""

import ui_watchdog as uw


class FakeClock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def make(alive_seq, target=object()):
    """Watchdog whose probe returns successive values from alive_seq."""
    seq = iter(alive_seq)
    restarts = []
    clock = FakeClock()
    wd = uw.Watchdog(find=lambda: target, alive=lambda t: next(seq),
                     restart=lambda: restarts.append(clock.t), clock=clock)
    return wd, restarts, clock


def test_healthy_never_restarts():
    wd, restarts, _ = make([True] * 10)
    assert [wd.check() for _ in range(10)] == ["ok"] * 10
    assert restarts == []


def test_single_miss_is_tolerated():
    # one slow probe (GC pause) must not restart the browser
    wd, restarts, _ = make([True, False, True, True])
    assert [wd.check() for _ in range(4)] == ["ok", "fail", "ok", "ok"]
    assert restarts == []


def test_consecutive_misses_restart_once_then_cooldown():
    wd, restarts, clock = make([False] * 10)
    assert wd.check() == "fail"
    assert wd.check() == "restart"
    assert len(restarts) == 1
    # inside cooldown: no probing, no second restart stacked on the first
    for _ in range(5):
        clock.t += 10
        assert wd.check() == "cooldown"
    assert len(restarts) == 1
    clock.t += uw.RESTART_COOLDOWN_S
    assert wd.check() == "fail"     # counter was reset by the restart


def test_absent_target_is_left_to_ui_sh_and_resets_count():
    wd, restarts, _ = make([False] * 5)
    assert wd.check() == "fail"
    wd.find = lambda: None
    assert wd.check() == "absent"
    assert wd.fails == 0
    assert restarts == []
