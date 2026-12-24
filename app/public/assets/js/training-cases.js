// app/public/assets/js/training-cases.js
/**
 * Generador determinista de 200 casos de práctica sobre la jornada de un
 * equipo de desarrollo. Los textos salen de los diccionarios i18n; los datos
 * concretos (tickets, commits, PRs, personas) se resuelven con el estado real
 * del panel para que el caso nunca falle si algo ya estaba registrado.
 */
(function () {
    'use strict';

    var TOTAL = 200;
    var PREFIXES = ['feat', 'fix', 'docs', 'refactor', 'test'];
    var SLUGS = [
        'validar-formulario', 'revisar-foco', 'ajustar-contraste', 'documentar-flujo',
        'ordenar-tauler', 'provar-teclat', 'optimitzar-consulta', 'millorar-missatges',
        'afegir-filtre', 'corregir-desplacament', 'protegir-dades', 'simplificar-estats',
        'automatitzar-proves', 'registrar-decisio', 'actualitzar-textos', 'reduir-consultes',
        'pujar-accessibilitat', 'netejar-codi', 'preparar-demo', 'revisar-sessions',
        'comprovar-errors', 'endurir-validacio', 'traduir-pantalla', 'mesurar-rendiment'
    ];
    var CHANNELS = ['general', 'frontend', 'backend', 'qa', 'random'];
    var TICKET_STATUSES = ['backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'done'];
    var TICKET_CREATE_STATUSES = ['backlog', 'todo'];
    var PR_STATUSES = ['open', 'changes_requested', 'approved', 'merged'];
    var POINTS = [1, 2, 3, 5, 8];

    var COUNTS = {
        create_ticket: 32,
        update_ticket_status: 18,
        assign_ticket: 14,
        standup: 22,
        create_commit: 24,
        sync_commit: 10,
        create_pr: 24,
        update_pr: 14,
        send_message: 20,
        set_own_mode: 8,
        set_member_mode: 8,
        close_day: 6
    };

    function tr(key, params) {
        if (window.I18n && typeof window.I18n.t === 'function') {
            return window.I18n.t(key, params);
        }
        return key;
    }

    function mulberry32(seed) {
        var a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            var t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function shuffle(list, rand) {
        var copy = list.slice();
        for (var i = copy.length - 1; i > 0; i--) {
            var j = Math.floor(rand() * (i + 1));
            var tmp = copy[i];
            copy[i] = copy[j];
            copy[j] = tmp;
        }
        return copy;
    }

    function categoryTotal() {
        var total = 0;
        Object.keys(COUNTS).forEach(function (key) { total += COUNTS[key]; });
        return total;
    }

    function makeSpecs() {
        var example = {
            category: 'standup',
            roles: ['student', 'teacher'],
            isExample: true,
            spec: { yesterdayKey: 'training.standup_yesterday.1', todayKey: 'training.standup_today.1', blockerKey: null, blockedTicket: false }
        };
        var rest = [];

        var i;
        for (i = 0; i < COUNTS.create_ticket; i++) {
            var assigneeKinds = ['none', 'self', 'member'];
            rest.push({
                category: 'create_ticket',
                roles: ['student', 'teacher'],
                spec: {
                    titleKey: 'training.ticket_title.' + ((i % 12) + 1),
                    criteriaKey: (i % 4 === 3) ? null : 'training.ticket_criteria.' + ((i % 6) + 1),
                    points: POINTS[i % POINTS.length],
                    status: TICKET_CREATE_STATUSES[i % TICKET_CREATE_STATUSES.length],
                    assigneeKind: assigneeKinds[Math.floor(i / 2) % assigneeKinds.length],
                    memberSlot: (i % 3)
                }
            });
        }

        for (i = 0; i < COUNTS.update_ticket_status; i++) {
            var desired = TICKET_STATUSES[(i + 2) % TICKET_STATUSES.length];
            var fromHint = TICKET_STATUSES[(i + 2 + 1 + (i % 3)) % TICKET_STATUSES.length];
            rest.push({
                category: 'update_ticket_status',
                roles: ['student', 'teacher'],
                spec: { status: desired, fromHint: fromHint === desired ? TICKET_STATUSES[0] : fromHint }
            });
        }

        for (i = 0; i < COUNTS.assign_ticket; i++) {
            var kinds = ['self', 'none', 'member', 'member'];
            rest.push({
                category: 'assign_ticket',
                roles: ['student', 'teacher'],
                spec: { assigneeKind: kinds[i % kinds.length], memberSlot: i % 4, slot: i }
            });
        }

        for (i = 0; i < COUNTS.standup - 1; i++) {
            rest.push({
                category: 'standup',
                roles: ['student', 'teacher'],
                spec: {
                    yesterdayKey: 'training.standup_yesterday.' + ((i % 8) + 1),
                    todayKey: 'training.standup_today.' + (((i * 3 + 1) % 8) + 1),
                    blockerKey: (i % 3 === 2) ? ('training.standup_blocker.' + ((i % 6) + 1)) : null,
                    blockedTicket: (i % 5 === 4),
                    slot: i
                }
            });
        }

        for (i = 0; i < COUNTS.create_commit; i++) {
            rest.push({
                category: 'create_commit',
                roles: ['student', 'teacher'],
                spec: {
                    prefix: PREFIXES[i % PREFIXES.length],
                    slug: SLUGS[(i * 5) % SLUGS.length],
                    withTicket: (i % 4 !== 3),
                    ticketSlot: i % 4,
                    messageKey: 'training.commit_message.' + ((i % 12) + 1)
                }
            });
        }

        for (i = 0; i < COUNTS.sync_commit; i++) {
            rest.push({
                category: 'sync_commit',
                roles: ['student', 'teacher'],
                spec: { slot: i }
            });
        }

        for (i = 0; i < COUNTS.create_pr; i++) {
            rest.push({
                category: 'create_pr',
                roles: ['student', 'teacher'],
                spec: {
                    prefix: PREFIXES[(i + 1) % PREFIXES.length],
                    slug: SLUGS[(i * 7 + 3) % SLUGS.length],
                    ticketSlot: i % 5,
                    summaryKey: 'training.pr_summary.' + ((i % 8) + 1),
                    testNotesKey: (i % 4 === 3) ? null : ('training.pr_test_notes.' + ((i % 6) + 1))
                }
            });
        }

        for (i = 0; i < COUNTS.update_pr; i++) {
            rest.push({
                category: 'update_pr',
                roles: ['student', 'teacher'],
                spec: { status: PR_STATUSES[i % PR_STATUSES.length], slot: i }
            });
        }

        for (i = 0; i < COUNTS.send_message; i++) {
            rest.push({
                category: 'send_message',
                roles: ['student', 'teacher'],
                spec: {
                    channel: CHANNELS[i % CHANNELS.length],
                    bodyKey: 'training.chat_message.' + ((i % 12) + 1)
                }
            });
        }

        for (i = 0; i < COUNTS.set_own_mode; i++) {
            rest.push({
                category: 'set_own_mode',
                roles: ['student', 'teacher'],
                spec: { mode: (i % 2 === 0) ? 'guided' : 'free' }
            });
        }

        for (i = 0; i < COUNTS.set_member_mode; i++) {
            rest.push({
                category: 'set_member_mode',
                roles: ['student', 'teacher'],
                spec: {
                    memberSlot: i % 5,
                    mode: (i % 2 === 0) ? 'guided' : 'free',
                    lock: (i % 3 === 0)
                }
            });
        }

        for (i = 0; i < COUNTS.close_day; i++) {
            rest.push({
                category: 'close_day',
                roles: ['student', 'teacher'],
                spec: { slot: i }
            });
        }

        var rand = mulberry32(20261221);
        var shuffled = shuffle(rest, rand);
        var ordered = [example].concat(shuffled).slice(0, TOTAL);
        return ordered.map(function (item, index) {
            return {
                id: 'case-' + String(index + 1).padStart(3, '0'),
                number: index + 1,
                category: item.category,
                roles: item.roles,
                isExample: Boolean(item.isExample),
                spec: item.spec
            };
        });
    }

    var SPECS = makeSpecs();

    function ticketStatusLabel(status) {
        return tr('ticket_status.' + status);
    }

    function prStatusLabel(status) {
        return tr('pr_status.' + status);
    }

    function channelLabel(channel) {
        return tr('channel.' + channel);
    }

    function modeLabel(mode) {
        return tr(mode === 'guided' ? 'mode.guided' : 'mode.free');
    }

    function modeShortLabel(mode) {
        return tr(mode === 'guided' ? 'mode.guided_short' : 'mode.free_short');
    }

    function lockLabel(value) {
        return tr(value ? 'equipo.lock_on' : 'equipo.lock_off');
    }

    function canManageTicket(ticket, user) {
        if (user.sprint_role === 'teacher') return true;
        if (ticket.assignee_id === null || ticket.assignee_id === undefined) return true;
        return Number(ticket.assignee_id) === Number(user.id);
    }

    function canManagePr(pr, user) {
        return user.sprint_role === 'teacher' || Number(pr.author_id) === Number(user.id);
    }

    function memberForSlot(team, user, slot) {
        if (!team || !team.length) return null;
        var others = team.filter(function (m) { return Number(m.id) !== Number(user.id); });
        var pool = others.length ? others : team;
        return pool[slot % pool.length];
    }

    function ticketTitle(ticket) {
        return ticket.code + ' · ' + ticket.title;
    }

    function row(labelKey, value) {
        return { label: tr(labelKey), value: String(value) };
    }

    function baseCase(spec, titleKey, screenKey, taskKey, taskParams, rows, expected) {
        return {
            id: spec.id,
            number: spec.number,
            category: spec.category,
            roles: spec.roles,
            isExample: spec.isExample,
            spec: spec.spec,
            title: tr('training.title.' + spec.category),
            instruction: tr('training.instruction', {
                screen: tr(screenKey),
                task: tr(taskKey, taskParams)
            }),
            dataRows: rows,
            expected: expected || null,
            kind: spec.category,
            view: null,
            targetId: null
        };
    }

    function resolve(spec, data, appState) {
        if (!data || !data.user) return null;
        var user = data.user;
        var team = data.team || [];
        var tickets = data.tickets || [];
        var commits = data.commits || [];
        var prs = data.pull_requests || [];
        var s = spec.spec;
        var resolved;
        var rows;
        var expected;

        switch (spec.category) {
            case 'create_ticket': {
                var assignee = null;
                if (s.assigneeKind === 'self') assignee = user;
                else if (s.assigneeKind === 'member') assignee = memberForSlot(team, user, s.memberSlot);
                if (s.assigneeKind === 'member' && !assignee) assignee = user;
                var assigneeId = assignee ? Number(assignee.id) : null;
                var assigneeName = assignee ? assignee.name : tr('form.unassigned');
                var title = tr(s.titleKey);
                var criteria = s.criteriaKey ? tr(s.criteriaKey) : null;
                expected = {
                    title: title,
                    points: Number(s.points),
                    status: s.status,
                    assignee_id: assigneeId,
                    criteria: criteria
                };
                rows = [
                    row('form.title', title),
                    row('form.story_points', s.points),
                    row('form.initial_status', ticketStatusLabel(s.status)),
                    row('form.assignee', assigneeName)
                ];
                if (criteria) rows.push(row('form.acceptance_criteria', criteria));
                var existingTicket = tickets.find(function (t) {
                    var sameAssignee = (t.assignee_id === null || t.assignee_id === undefined)
                        ? assigneeId === null
                        : Number(t.assignee_id) === assigneeId;
                    return String(t.title).trim() === title
                        && Number(t.story_points) === Number(s.points)
                        && String(t.status) === s.status
                        && sameAssignee
                        && String(t.acceptance_criteria || '').trim() === String(criteria || '').trim();
                });
                resolved = baseCase(spec, 'training.title.create_ticket', 'nav.tablero', 'training.task.create_ticket', {}, rows, expected);
                resolved.view = 'tablero';
                resolved.targetId = 'newTicketPanel';
                resolved.openTicketPanel = true;
                resolved.already = Boolean(existingTicket);
                return resolved;
            }

            case 'update_ticket_status': {
                var candidates = tickets.filter(function (t) {
                    return canManageTicket(t, user) && String(t.status) !== s.status;
                });
                if (!candidates.length) return null;
                var preferred = candidates.find(function (t) { return String(t.status) === s.fromHint; });
                var ticket = preferred || candidates[0];
                expected = { ticketId: Number(ticket.id), ticketCode: ticket.code, status: s.status };
                rows = [
                    row('commits.pr_ticket', ticketTitle(ticket)),
                    row('training.field_status', ticketStatusLabel(s.status))
                ];
                resolved = baseCase(spec, 'training.title.update_ticket_status', 'nav.tablero',
                    'training.task.update_ticket_status',
                    { code: ticket.code, title: ticket.title, status: ticketStatusLabel(s.status) },
                    rows, expected);
                resolved.view = 'tablero';
                resolved.targetId = 'ticket-status-' + ticket.id;
                resolved.already = false;
                return resolved;
            }

            case 'assign_ticket': {
                var target = null;
                if (s.assigneeKind === 'self') target = user;
                else if (s.assigneeKind === 'member') target = memberForSlot(team, user, s.memberSlot);
                var targetId = target ? Number(target.id) : null;
                var targetName = target ? target.name : tr('form.unassigned');
                var manageable = tickets.filter(function (t) {
                    if (!canManageTicket(t, user)) return false;
                    var current = (t.assignee_id === null || t.assignee_id === undefined) ? null : Number(t.assignee_id);
                    return current !== targetId;
                });
                if (!manageable.length) return null;
                var assignTicket = manageable[s.slot % manageable.length];
                expected = { ticketId: Number(assignTicket.id), ticketCode: assignTicket.code, assignee_id: targetId };
                rows = [
                    row('commits.pr_ticket', ticketTitle(assignTicket)),
                    row('form.assignee', targetName)
                ];
                resolved = baseCase(spec, 'training.title.assign_ticket', 'nav.tablero',
                    'training.task.assign_ticket',
                    { code: assignTicket.code, title: assignTicket.title, assignee: targetName },
                    rows, expected);
                resolved.view = 'tablero';
                resolved.targetId = 'ticket-assignee-' + assignTicket.id;
                resolved.already = false;
                return resolved;
            }

            case 'standup': {
                var blockedTicket = null;
                if (s.blockedTicket && tickets.length) {
                    blockedTicket = tickets[s.slot ? (s.slot % tickets.length) : 0];
                }
                var yesterday = tr(s.yesterdayKey);
                var today = tr(s.todayKey);
                var blocker = s.blockerKey ? tr(s.blockerKey) : null;
                var blockedId = blockedTicket ? Number(blockedTicket.id) : null;
                expected = {
                    yesterday_text: yesterday,
                    today_text: today,
                    blocker_text: blocker,
                    blocked_ticket_id: blockedId
                };
                rows = [
                    row('standup.yesterday', yesterday),
                    row('standup.today', today)
                ];
                if (blocker) rows.push(row('standup.blockers', blocker));
                if (blockedTicket) rows.push(row('standup.blocked_ticket', ticketTitle(blockedTicket)));
                var checkin = data.today_checkin;
                var sameCheckin = false;
                if (checkin) {
                    var checkinBlocked = (checkin.blocked_ticket_id === null || checkin.blocked_ticket_id === undefined)
                        ? null : Number(checkin.blocked_ticket_id);
                    sameCheckin = String(checkin.yesterday_text || '').trim() === yesterday
                        && String(checkin.today_text || '').trim() === today
                        && String(checkin.blocker_text || '').trim() === String(blocker || '')
                        && checkinBlocked === blockedId;
                }
                resolved = baseCase(spec, 'training.title.standup', 'nav.standup', 'training.task.standup', {}, rows, expected);
                resolved.view = 'standup';
                resolved.targetId = 'standupForm';
                resolved.already = sameCheckin;
                return resolved;
            }

            case 'create_commit': {
                var commitTicket = null;
                var commitCode = 'T-100';
                if (s.withTicket) {
                    if (!tickets.length) return null;
                    commitTicket = tickets[s.ticketSlot % tickets.length];
                    commitCode = commitTicket.code;
                }
                var branch = s.prefix + '/' + commitCode + '-' + s.slug;
                var message = tr(s.messageKey);
                expected = { branch_name: branch, ticket_id: commitTicket ? Number(commitTicket.id) : null, message: message };
                rows = [];
                if (commitTicket) rows.push(row('commits.related_ticket', ticketTitle(commitTicket)));
                else rows.push(row('commits.related_ticket', tr('common.none')));
                rows.push(row('commits.branch', branch));
                rows.push(row('commits.message', message));
                var existingCommit = commits.some(function (c) {
                    var cTicket = (c.ticket_id === null || c.ticket_id === undefined) ? null : Number(c.ticket_id);
                    return Number(c.user_id) === Number(user.id)
                        && String(c.branch_name) === branch
                        && String(c.message) === message
                        && cTicket === expected.ticket_id;
                });
                resolved = baseCase(spec, 'training.title.create_commit', 'nav.commits',
                    'training.task.create_commit', { code: commitCode }, rows, expected);
                resolved.view = 'commits';
                resolved.targetId = 'commitForm';
                resolved.already = existingCommit;
                return resolved;
            }

            case 'sync_commit': {
                var accessible = commits.filter(function (c) {
                    var synced = Boolean(c.synced_at && c.remote_sha);
                    return !synced && (user.sprint_role === 'teacher' || Number(c.user_id) === Number(user.id));
                });
                if (!accessible.length) return null;
                var syncCommit = accessible[s.slot % accessible.length];
                expected = { commitId: Number(syncCommit.id), branch_name: syncCommit.branch_name };
                rows = [
                    row('commits.branch', syncCommit.branch_name),
                    row('commits.message', syncCommit.message)
                ];
                resolved = baseCase(spec, 'training.title.sync_commit', 'nav.commits',
                    'training.task.sync_commit', { branch: syncCommit.branch_name }, rows, expected);
                resolved.view = 'commits';
                resolved.targetId = 'commit-sync-' + syncCommit.id;
                resolved.already = false;
                return resolved;
            }

            case 'create_pr': {
                if (!tickets.length) return null;
                var prTicket = tickets[s.ticketSlot % tickets.length];
                var source = s.prefix + '/' + prTicket.code + '-' + s.slug;
                var summary = tr(s.summaryKey);
                var testNotes = s.testNotesKey ? tr(s.testNotesKey) : null;
                expected = {
                    ticket_id: Number(prTicket.id),
                    ticketCode: prTicket.code,
                    source_branch: source,
                    target_branch: 'main',
                    summary: summary,
                    test_notes: testNotes
                };
                rows = [
                    row('commits.pr_ticket', ticketTitle(prTicket)),
                    row('commits.source', source),
                    row('commits.target', 'main'),
                    row('commits.summary', summary)
                ];
                if (testNotes) rows.push(row('commits.test_notes', testNotes));
                var existingPr = prs.some(function (p) {
                    return Number(p.author_id) === Number(user.id)
                        && Number(p.ticket_id) === expected.ticket_id
                        && String(p.source_branch) === source
                        && String(p.target_branch) === 'main'
                        && String(p.summary) === summary
                        && String(p.test_notes || '').trim() === String(testNotes || '').trim();
                });
                resolved = baseCase(spec, 'training.title.create_pr', 'nav.commits',
                    'training.task.create_pr', { code: prTicket.code }, rows, expected);
                resolved.view = 'commits';
                resolved.targetId = 'prForm';
                resolved.already = existingPr;
                return resolved;
            }

            case 'update_pr': {
                var manageablePrs = prs.filter(function (p) {
                    return canManagePr(p, user) && String(p.status) !== s.status;
                });
                if (!manageablePrs.length) return null;
                var pr = manageablePrs[s.slot % manageablePrs.length];
                expected = { prId: Number(pr.id), status: s.status };
                rows = [
                    row('training.field_pr', '#' + pr.id + ' · ' + pr.ticket_title),
                    row('training.field_pr_status', prStatusLabel(s.status))
                ];
                resolved = baseCase(spec, 'training.title.update_pr', 'nav.commits',
                    'training.task.update_pr',
                    { id: pr.id, title: pr.ticket_title, status: prStatusLabel(s.status) },
                    rows, expected);
                resolved.view = 'commits';
                resolved.targetId = 'pr-status-' + pr.id;
                resolved.already = false;
                return resolved;
            }

            case 'send_message': {
                var body = tr(s.bodyKey);
                expected = { channel: s.channel, body: body };
                rows = [
                    row('chat.channel', channelLabel(s.channel)),
                    row('training.field_message_body', body)
                ];
                var existingMessage = false;
                if (appState && appState.channel === s.channel && Array.isArray(appState.messages)) {
                    existingMessage = appState.messages.some(function (m) {
                        return Number(m.user_id) === Number(user.id) && String(m.body).trim() === body;
                    });
                }
                resolved = baseCase(spec, 'training.title.send_message', 'nav.chat',
                    'training.task.send_message', { channel: channelLabel(s.channel) }, rows, expected);
                resolved.view = 'chat';
                resolved.targetId = 'chatChannel';
                resolved.already = existingMessage;
                return resolved;
            }

            case 'set_own_mode': {
                if (user.sprint_role !== 'teacher' && Number(user.mode_locked_by_teacher) === 1) return null;
                expected = { mode: s.mode };
                rows = [row('training.field_mode', modeLabel(s.mode))];
                resolved = baseCase(spec, 'training.title.set_own_mode', 'nav.equipo',
                    'training.task.set_own_mode', { mode: modeLabel(s.mode) }, rows, expected);
                resolved.view = 'equipo';
                resolved.targetId = 'modeControls';
                resolved.kind = 'own_mode';
                resolved.already = user.learning_mode === s.mode;
                return resolved;
            }

            case 'set_member_mode': {
                var member = memberForSlot(team, user, s.memberSlot);
                if (user.sprint_role === 'teacher' && member && Number(member.id) !== Number(user.id)) {
                    expected = { userId: Number(member.id), name: member.name, mode: s.mode, lock: Boolean(s.lock) };
                    rows = [
                        row('training.field_member', member.name),
                        row('training.field_mode', modeShortLabel(s.mode)),
                        row('training.field_lock', lockLabel(Boolean(s.lock)))
                    ];
                    resolved = baseCase(spec, 'training.title.set_member_mode', 'nav.equipo',
                        'training.task.set_member_mode',
                        {
                            name: member.name,
                            mode: modeShortLabel(s.mode),
                            lock: tr(Boolean(s.lock) ? 'training.lock_on' : 'training.lock_off')
                        },
                        rows, expected);
                    resolved.view = 'equipo';
                    resolved.targetId = 'member-mode-' + member.id;
                    resolved.kind = 'member_mode';
                    resolved.already = member.learning_mode === s.mode
                        && Boolean(Number(member.mode_locked_by_teacher) === 1) === Boolean(s.lock);
                    return resolved;
                }
                // El alumnado no puede cambiar el modo de otras personas: practica con el suyo.
                if (Number(user.mode_locked_by_teacher) === 1) return null;
                expected = { mode: s.mode };
                rows = [row('training.field_mode', modeLabel(s.mode))];
                resolved = baseCase(spec, 'training.title.set_own_mode', 'nav.equipo',
                    'training.task.set_own_mode', { mode: modeLabel(s.mode) }, rows, expected);
                resolved.view = 'equipo';
                resolved.targetId = 'modeControls';
                resolved.kind = 'own_mode';
                resolved.already = user.learning_mode === s.mode;
                return resolved;
            }

            case 'close_day': {
                expected = { close: true };
                rows = [row('cierre.checklist', tr('cierre.close'))];
                resolved = baseCase(spec, 'training.title.close_day', 'nav.cierre', 'training.task.close_day', {}, rows, expected);
                resolved.view = 'cierre';
                resolved.targetId = 'closeDayButton';
                resolved.already = user.daily_step === 'completed';
                return resolved;
            }

            default:
                return null;
        }
    }

    function isFeasible(spec, data) {
        if (!data || !data.user) return false;
        var user = data.user;
        var role = user.sprint_role === 'teacher' ? 'teacher' : 'student';
        if (spec.roles.indexOf(role) === -1) return false;
        if (role === 'student' && user.learning_mode === 'guided') {
            var rank = { daily: 0, pick_ticket: 1, create_branch: 2, commit_work: 2, open_pr: 3, close_day: 4, completed: 5 };
            var current = rank[user.daily_step];
            if (current === undefined) current = 0;
            if (spec.category === 'update_ticket_status' || spec.category === 'assign_ticket') {
                if (current < 1) return false;
            }
            if (spec.category === 'create_commit' && current < 2) return false;
            if (spec.category === 'create_pr' && current < 3) return false;
            if (spec.category === 'close_day' && current < 4) return false;
            if ((spec.category === 'set_member_mode' || spec.category === 'set_own_mode')
                && Number(user.mode_locked_by_teacher) === 1) return false;
        }
        return true;
    }

    window.TrainingCases = Object.freeze({
        total: TOTAL,
        count: SPECS.length,
        all: function () {
            return SPECS.map(function (spec) {
                return {
                    id: spec.id,
                    number: spec.number,
                    category: spec.category,
                    roles: spec.roles.slice(),
                    isExample: spec.isExample,
                    spec: spec.spec
                };
            });
        },
        get: function (id) {
            return SPECS.find(function (spec) { return spec.id === id; }) || null;
        },
        isFeasible: isFeasible,
        resolve: resolve
    });
})();
