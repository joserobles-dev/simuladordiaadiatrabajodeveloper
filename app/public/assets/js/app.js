// app/public/assets/js/app.js
/**
 * Panel del Simulador de Equipo Fullstack.
 * DOM construido con textContent (sin innerHTML) para evitar XSS.
 */
(function () {
    'use strict';

    var I18n = window.I18n || {
        locale: 'ca',
        bcp47: 'ca-ES',
        t: function (key) { return key; }
    };

    function tr(key, params) {
        return I18n.t(key, params);
    }

    var state = {
        data: null,
        view: 'resumen',
        channel: 'general',
        messages: [],
        standupPrefilled: false,
        busy: false,
        guideOpen: false,
        guideStep: 0
    };

    var VIEWS = ['resumen', 'tablero', 'standup', 'commits', 'chat', 'equipo', 'cierre'];
    var VIEW_TITLES = {
        resumen: 'nav.resumen',
        tablero: 'nav.tablero',
        standup: 'nav.standup',
        commits: 'nav.commits',
        chat: 'nav.chat',
        equipo: 'nav.equipo',
        cierre: 'nav.cierre'
    };
    var ROLE_LABELS = {
        teacher: 'role.teacher',
        product_owner: 'role.product_owner',
        tech_lead: 'role.tech_lead',
        frontend: 'role.frontend',
        backend: 'role.backend',
        qa: 'role.qa'
    };
    var TICKET_STATUSES = [
        { key: 'backlog', label: tr('ticket_status.backlog') },
        { key: 'todo', label: tr('ticket_status.todo') },
        { key: 'in_progress', label: tr('ticket_status.in_progress') },
        { key: 'in_review', label: tr('ticket_status.in_review') },
        { key: 'blocked', label: tr('ticket_status.blocked') },
        { key: 'done', label: tr('ticket_status.done') }
    ];
    var PR_STATUSES = [
        { key: 'open', label: tr('pr_status.open') },
        { key: 'changes_requested', label: tr('pr_status.changes_requested') },
        { key: 'approved', label: tr('pr_status.approved') },
        { key: 'merged', label: tr('pr_status.merged') }
    ];
    var SPRINT_STATUS_LABELS = {
        planned: tr('sprint_status.planned'),
        active: tr('sprint_status.active'),
        closed: tr('sprint_status.closed')
    };
    var CHANNEL_LABELS = {
        general: tr('channel.general'),
        frontend: tr('channel.frontend'),
        backend: tr('channel.backend'),
        qa: tr('channel.qa'),
        random: tr('channel.random')
    };
    var STEP_LABELS = {
        daily: tr('step.daily'),
        pick_ticket: tr('step.pick_ticket'),
        create_branch: tr('step.create_branch'),
        commit_work: tr('step.commit_work'),
        open_pr: tr('step.open_pr'),
        close_day: tr('step.close_day'),
        completed: tr('step.completed')
    };
    var STEP_RANK = { daily: 0, pick_ticket: 1, create_branch: 2, commit_work: 2, open_pr: 3, close_day: 4, completed: 5 };
    var GUIDED_STAGES = [
        { key: 'daily', label: tr('stage.daily') },
        { key: 'pick_ticket', label: tr('stage.pick_ticket') },
        { key: 'create_branch', label: tr('stage.create_branch') },
        { key: 'open_pr', label: tr('stage.open_pr') },
        { key: 'close_day', label: tr('stage.close_day') },
        { key: 'completed', label: tr('stage.completed') }
    ];
    var NEXT_STEP = {
        daily: { text: tr('next.daily.text'), view: 'standup', action: tr('next.daily.action') },
        pick_ticket: { text: tr('next.pick_ticket.text'), view: 'tablero', action: tr('next.pick_ticket.action') },
        create_branch: { text: tr('next.create_branch.text'), view: 'commits', action: tr('next.create_branch.action') },
        commit_work: { text: tr('next.create_branch.text'), view: 'commits', action: tr('next.create_branch.action') },
        open_pr: { text: tr('next.open_pr.text'), view: 'commits', action: tr('next.open_pr.action') },
        close_day: { text: tr('next.close_day.text'), view: 'cierre', action: tr('next.close_day.action') },
        completed: { text: tr('next.completed.text'), view: null, action: null }
    };

    var GUIDE_STEPS = {
        student: [
            { view: null, target: null },
            { view: 'resumen', target: 'resumenContent' },
            { view: 'tablero', target: 'kanbanBoard' },
            { view: 'standup', target: 'standupForm' },
            { view: 'commits', target: 'commitForm' },
            { view: 'chat', target: 'chatForm' },
            { view: 'equipo', target: 'modeControls' },
            { view: 'cierre', target: 'closeDayButton' },
            { view: null, target: null }
        ],
        teacher: [
            { view: null, target: null },
            { view: 'resumen', target: 'resumenContent' },
            { view: 'tablero', target: 'kanbanBoard' },
            { view: 'standup', target: 'standupList' },
            { view: 'commits', target: 'commitList' },
            { view: 'chat', target: 'chatMessages' },
            { view: 'equipo', target: 'teamList' },
            { view: 'cierre', target: 'closeDayButton' },
            { view: null, target: null }
        ]
    };

    /* ---------- Utilidades DOM seguras ---------- */

    function byId(id) {
        return document.getElementById(id);
    }

    function clear(node) {
        if (node) node.replaceChildren();
    }

    function appendChildren(node, children) {
        children.forEach(function (child) {
            if (child === null || child === undefined || child === false) return;
            if (Array.isArray(child)) {
                appendChildren(node, child);
                return;
            }
            node.append(child instanceof Node ? child : document.createTextNode(String(child)));
        });
    }

    function el(tag, attrs, ...children) {
        var node = document.createElement(tag);
        if (attrs) {
            Object.keys(attrs).forEach(function (key) {
                var value = attrs[key];
                if (value === null || value === undefined || value === false) return;
                if (key === 'class') {
                    node.className = value;
                } else if (key === 'text') {
                    node.textContent = value;
                } else if (key.indexOf('on') === 0 && typeof value === 'function') {
                    node.addEventListener(key.slice(2), value);
                } else if (value === true) {
                    node.setAttribute(key, '');
                } else {
                    node.setAttribute(key, String(value));
                }
            });
        }
        appendChildren(node, children);
        return node;
    }

    function kv(pairs) {
        var dl = el('dl', { class: 'kv' });
        pairs.forEach(function (pair) {
            dl.append(el('dt', null, pair[0]), el('dd', null, pair[1]));
        });
        return dl;
    }

    function emptyMessage(text) {
        return el('p', { class: 'empty' }, text);
    }

    function roleLabel(role) {
        var key = ROLE_LABELS[role];
        return key ? tr(key) : (role || tr('role.none'));
    }

    function ticketStatusLabel(status) {
        var found = TICKET_STATUSES.find(function (item) { return item.key === status; });
        return found ? found.label : status;
    }

    function prStatusLabel(status) {
        var found = PR_STATUSES.find(function (item) { return item.key === status; });
        return found ? found.label : status;
    }

    function formatPoints(value) {
        var number = Number(value);
        if (!isFinite(number)) return '—';
        return (Math.round(number * 10) / 10).toString() + ' ' + tr('common.pts');
    }

    function formatDateTime(value) {
        if (!value) return '—';
        var date = new Date(String(value).replace(' ', 'T'));
        if (isNaN(date.getTime())) return String(value);
        try {
            return date.toLocaleString(I18n.bcp47 || 'ca-ES', { dateStyle: 'short', timeStyle: 'short' });
        } catch (error) {
            return date.toLocaleString();
        }
    }

    /* ---------- Avisos accesibles ---------- */

    var statusTimer = null;

    function clearBanners() {
        window.clearTimeout(statusTimer);
        var status = byId('appStatus');
        var alert = byId('appAlert');
        if (status) { status.hidden = true; status.textContent = ''; }
        if (alert) { alert.hidden = true; alert.textContent = ''; }
    }

    function showStatus(message) {
        window.clearTimeout(statusTimer);
        var status = byId('appStatus');
        var alert = byId('appAlert');
        if (alert) { alert.hidden = true; alert.textContent = ''; }
        if (!status) return;
        status.textContent = message;
        status.hidden = false;
        statusTimer = window.setTimeout(function () {
            status.hidden = true;
        }, 8000);
    }

    function showAlert(message) {
        window.clearTimeout(statusTimer);
        var status = byId('appStatus');
        var alert = byId('appAlert');
        if (status) { status.hidden = true; status.textContent = ''; }
        if (!alert) return;
        alert.textContent = message;
        alert.hidden = false;
        try { alert.focus({ preventScroll: true }); } catch (error) { try { alert.focus(); } catch (e) { /* sin foco */ } }
        if (typeof alert.scrollIntoView === 'function') {
            alert.scrollIntoView({ block: 'nearest' });
        }
    }

    function handleError(error) {
        if (error && error.name === 'ApiError' && error.status === 401) {
            showAlert(tr('app.session_expired'));
            window.setTimeout(function () {
                window.location.assign('login.php');
            }, 1200);
            return;
        }
        var message = (error && typeof error.message === 'string' && error.message !== '')
            ? error.message
            : tr('app.unexpected_error');
        showAlert(message);
    }

    async function runAction(button, task) {
        if (state.busy) return;
        state.busy = true;
        if (button) {
            button.disabled = true;
            button.setAttribute('aria-busy', 'true');
        }
        try {
            await task();
        } catch (error) {
            handleError(error);
        } finally {
            state.busy = false;
            if (button && button.isConnected && button.getAttribute('aria-busy') === 'true') {
                button.disabled = false;
                button.removeAttribute('aria-busy');
            }
        }
    }

    /* ---------- Navegación entre vistas ---------- */

    function viewFromHash() {
        var hash = String(window.location.hash || '').replace(/^#/, '');
        return VIEWS.indexOf(hash) !== -1 ? hash : null;
    }

    function activateView(view, moveFocus) {
        if (VIEWS.indexOf(view) === -1) view = 'resumen';
        state.view = view;

        document.querySelectorAll('main .view').forEach(function (section) {
            section.hidden = section.getAttribute('data-view') !== view;
        });
        document.querySelectorAll('.nav-link').forEach(function (link) {
            if (link.getAttribute('data-view') === view) {
                link.setAttribute('aria-current', 'page');
            } else {
                link.removeAttribute('aria-current');
            }
        });
        document.title = tr('meta.panel_title', { view: tr(VIEW_TITLES[view]), app: tr('app.name') });

        if (moveFocus) {
            var section = document.querySelector('main .view[data-view="' + view + '"]');
            var heading = section ? section.querySelector('h2') : null;
            if (heading) {
                try { heading.focus({ preventScroll: false }); } catch (error) { heading.focus(); }
            }
        }
    }

    /* ---------- Renderizado general ---------- */

    function fillSelect(select, options, placeholder) {
        if (!select) return;
        var previous = select.value;
        clear(select);
        if (placeholder !== null && placeholder !== undefined) {
            select.append(el('option', { value: '' }, placeholder));
        }
        options.forEach(function (option) {
            select.append(el('option', { value: String(option.value) }, option.label));
        });
        var exists = Array.prototype.some.call(select.options, function (option) {
            return option.value === previous;
        });
        if (exists) {
            select.value = previous;
        } else if (placeholder !== null && placeholder !== undefined) {
            select.value = '';
        }
    }

    function fillGlobalSelects() {
        var data = state.data;
        var teamOptions = data.team.map(function (member) {
            return { value: member.id, label: member.name + ' · ' + roleLabel(member.sprint_role) };
        });
        var ticketOptions = data.tickets.map(function (ticket) {
            return { value: ticket.id, label: ticket.code + ' · ' + ticket.title };
        });
        fillSelect(byId('ticketAssignee'), teamOptions, tr('form.unassigned'));
        fillSelect(byId('blockedTicket'), ticketOptions, tr('common.none'));
        fillSelect(byId('commitTicket'), ticketOptions, tr('common.none'));
        fillSelect(byId('prTicket'), ticketOptions, tr('commits.select_ticket'));
    }

    function renderData() {
        var data = state.data;
        if (!data) return;
        var user = data.user;

        var roleBadge = byId('userRoleBadge');
        if (roleBadge) roleBadge.textContent = roleLabel(user.sprint_role);
        var footerUser = byId('footerUser');
        if (footerUser) footerUser.textContent = user.name;

        renderResumen();
        fillGlobalSelects();
        renderBoard();
        renderStandup();
        renderCommits();
        renderPullRequests();
        renderOwnMode();
        renderTeam();
        renderCloseDay();
    }

    /* ---------- Resumen ---------- */

    function renderResumen() {
        var root = byId('resumenContent');
        if (!root) return;
        clear(root);
        root.removeAttribute('aria-busy');

        var data = state.data;
        var user = data.user;
        var grid = el('div', { class: 'card-grid' });

        /* Sprint */
        var sprintBody;
        if (data.sprint) {
            var dayText = (data.sprint.day !== null && data.sprint.day !== undefined)
                ? tr('resumen.day_number', { day: data.sprint.day })
                : tr('resumen.out_of_range');
            sprintBody = kv([
                [tr('resumen.name'), data.sprint.name],
                [tr('resumen.goal'), data.sprint.goal || tr('resumen.no_goal')],
                [tr('resumen.dates'), data.sprint.starts_on + ' → ' + data.sprint.ends_on],
                [tr('resumen.status'), SPRINT_STATUS_LABELS[data.sprint.status] || data.sprint.status],
                [tr('resumen.day'), dayText]
            ]);
        } else {
            sprintBody = emptyMessage(tr('resumen.no_sprint'));
        }
        grid.append(el('article', { class: 'card' }, el('h3', null, tr('resumen.sprint')), sprintBody));

        /* Perfil */
        grid.append(el('article', { class: 'card' },
            el('h3', null, tr('resumen.profile')),
            kv([
                [tr('resumen.name'), user.name],
                [tr('resumen.email'), user.email],
                [tr('resumen.role'), roleLabel(user.sprint_role)],
                [tr('resumen.mode'), user.learning_mode === 'guided' ? tr('mode.guided_short') : tr('mode.free_short')],
                [tr('resumen.lock'), user.mode_locked_by_teacher === 1 ? tr('resumen.locked_by_teacher') : tr('resumen.no_lock')],
                [tr('resumen.current_step'), STEP_LABELS[user.daily_step] || user.daily_step]
            ])
        ));

        /* Equipo y tablero */
        var counts = {};
        TICKET_STATUSES.forEach(function (status) {
            counts[status.key] = data.tickets.filter(function (ticket) { return ticket.status === status.key; }).length;
        });
        var reparto = TICKET_STATUSES.map(function (status) {
            return status.label + ': ' + counts[status.key];
        }).join(' · ');
        var teamCount = data.team.length === 1
            ? tr('resumen.people_one')
            : tr('resumen.people_many', { count: data.team.length });
        var ticketCount = data.tickets.length === 1
            ? tr('resumen.tickets_one')
            : tr('resumen.tickets_many', { count: data.tickets.length });
        grid.append(el('article', { class: 'card' },
            el('h3', null, tr('resumen.team_board')),
            kv([
                [tr('resumen.team'), teamCount],
                [tr('resumen.tickets'), ticketCount],
                [tr('resumen.distribution'), reparto],
                [tr('resumen.standups_today'), String((data.checkins_today || []).length)]
            ])
        ));

        /* Ruta guiada */
        var rank = STEP_RANK[user.daily_step];
        if (rank === undefined) rank = 0;
        var completed = user.daily_step === 'completed';
        var stepsList = el('ol', { class: 'step-progress' });
        GUIDED_STAGES.forEach(function (stage, index) {
            var statusKey = completed ? 'done' : (index < rank ? 'done' : (index === rank ? 'current' : 'pending'));
            var statusText = statusKey === 'done'
                ? tr('state.done')
                : (statusKey === 'current' ? tr('state.current') : tr('state.pending'));
            var marker = statusKey === 'done' ? '✓' : (statusKey === 'current' ? '●' : '○');
            stepsList.append(el('li', { class: 'step step-' + statusKey },
                el('span', { class: 'step-marker', 'aria-hidden': 'true' }, marker),
                el('span', { class: 'step-label' }, stage.label),
                el('span', { class: 'step-state' }, statusText)
            ));
        });
        var progressNote = user.learning_mode === 'guided'
            ? tr('resumen.guided_note_guided')
            : tr('resumen.guided_note_free');
        grid.append(el('article', { class: 'card card-wide' },
            el('h3', null, tr('resumen.guided_path')),
            el('p', { class: 'form-hint' }, progressNote),
            stepsList
        ));

        /* Siguiente paso */
        var nextChildren;
        if (user.learning_mode === 'guided') {
            var next = NEXT_STEP[user.daily_step] || NEXT_STEP.daily;
            nextChildren = [el('h3', null, tr('resumen.next')), el('p', null, next.text)];
            if (next.view) {
                nextChildren.push(el('a', { class: 'btn btn-primary btn-small', href: '#' + next.view }, next.action));
            }
        } else {
            nextChildren = [
                el('h3', null, tr('resumen.next')),
                el('p', null, tr('next.free.text')),
                el('a', { class: 'btn btn-primary btn-small', href: '#tablero' }, tr('next.free.action'))
            ];
        }
        grid.append(el('article', { class: 'card' }, nextChildren));

        root.append(grid);
    }

    /* ---------- Tablero ---------- */

    function canManageTicket(ticket, user) {
        if (user.sprint_role === 'teacher') return true;
        if (ticket.assignee_id === null || ticket.assignee_id === undefined) return true;
        return Number(ticket.assignee_id) === Number(user.id);
    }

    function renderTicketCard(ticket, user) {
        var titleId = 'ticket-title-' + ticket.id;
        var top = el('div', { class: 'ticket-top' },
            el('span', { class: 'ticket-code mono' }, ticket.code),
            el('span', { class: 'ticket-points mono' }, formatPoints(ticket.story_points))
        );
        var heading = el('h4', { id: titleId, class: 'ticket-title' }, ticket.title);
        var meta = el('div', { class: 'ticket-meta-list' },
            el('p', { class: 'ticket-meta' }, el('strong', null, tr('board.assignee') + ': '), ticket.assignee_name || tr('form.unassigned')),
            ticket.branch_name
                ? el('p', { class: 'ticket-meta' }, el('strong', null, tr('board.branch') + ': '), el('code', null, ticket.branch_name))
                : null
        );

        var children = [top, heading, meta];
        if (ticket.acceptance_criteria) {
            children.push(el('details', { class: 'ticket-criteria' },
                el('summary', null, tr('board.criteria_summary')),
                el('p', null, ticket.acceptance_criteria)
            ));
        }

        if (!canManageTicket(ticket, user)) {
            children.push(el('p', { class: 'ticket-lock' }, tr('board.locked_note')));
        } else {
            var statusId = 'ticket-status-' + ticket.id;
            var assigneeId = 'ticket-assignee-' + ticket.id;

            var statusSelect = el('select', { id: statusId, name: 'status' });
            TICKET_STATUSES.forEach(function (status) {
                statusSelect.append(el('option', { value: status.key }, status.label));
            });
            statusSelect.value = ticket.status;

            var assigneeSelect = el('select', { id: assigneeId, name: 'assignee_id' });
            assigneeSelect.append(el('option', { value: '' }, tr('form.unassigned')));
            state.data.team.forEach(function (member) {
                assigneeSelect.append(el('option', { value: String(member.id) }, member.name));
            });
            assigneeSelect.value = (ticket.assignee_id !== null && ticket.assignee_id !== undefined)
                ? String(ticket.assignee_id)
                : '';

            children.push(el('form', { class: 'ticket-form', 'data-ticket-id': ticket.id },
                el('div', { class: 'field' },
                    el('label', { for: statusId }, tr('board.status_label', { code: ticket.code })),
                    statusSelect
                ),
                el('div', { class: 'field' },
                    el('label', { for: assigneeId }, tr('board.assignee_label', { code: ticket.code })),
                    assigneeSelect
                ),
                el('button', { type: 'submit', class: 'btn btn-primary btn-small' }, tr('board.save_changes'))
            ));
        }

        return el('article', { class: 'ticket-card', 'aria-labelledby': titleId }, children);
    }

    function renderBoard() {
        var board = byId('kanbanBoard');
        if (!board) return;
        clear(board);
        board.removeAttribute('aria-busy');

        var user = state.data.user;
        TICKET_STATUSES.forEach(function (column) {
            var tickets = state.data.tickets.filter(function (ticket) { return ticket.status === column.key; });
            var headingId = 'column-' + column.key;
            var columnNode = el('section', { class: 'kanban-column', 'aria-labelledby': headingId },
                el('h3', { id: headingId, class: 'column-title' },
                    el('span', null, column.label),
                    el('span', { class: 'count-badge' }, String(tickets.length))
                ),
                el('div', { class: 'column-body' },
                    tickets.length
                        ? tickets.map(function (ticket) { return renderTicketCard(ticket, user); })
                        : emptyMessage(tr('board.empty'))
                )
            );
            board.append(columnNode);
        });
    }

    /* ---------- Standup ---------- */

    function fillStandupForm() {
        var checkin = state.data.today_checkin;
        var setValue = function (id, value) {
            var field = byId(id);
            if (field) field.value = value || '';
        };
        setValue('yesterdayText', checkin ? checkin.yesterday_text : '');
        setValue('todayText', checkin ? checkin.today_text : '');
        setValue('blockerText', checkin ? checkin.blocker_text : '');
        var blockedTicket = byId('blockedTicket');
        if (blockedTicket) {
            blockedTicket.value = (checkin && checkin.blocked_ticket_id) ? String(checkin.blocked_ticket_id) : '';
        }
        state.standupPrefilled = true;
    }

    function renderStandup() {
        var dateEl = byId('standupDate');
        if (dateEl) dateEl.textContent = state.data.today || '—';
        if (!state.standupPrefilled) {
            fillStandupForm();
        }
        renderStandupList();
    }

    function renderStandupList() {
        var container = byId('standupList');
        if (!container) return;
        clear(container);

        var user = state.data.user;
        var checkins = state.data.checkins_today || [];
        if (checkins.length === 0) {
            container.append(emptyMessage(tr('standup.empty')));
            return;
        }

        checkins.forEach(function (checkin) {
            var pairs = [
                [tr('standup.kv_yesterday'), checkin.yesterday_text],
                [tr('standup.kv_today'), checkin.today_text]
            ];
            var blockerParts = [];
            if (checkin.blocker_text) blockerParts.push(checkin.blocker_text);
            if (checkin.blocked_ticket_code) blockerParts.push(tr('standup.blocked_ref', { code: checkin.blocked_ticket_code }));
            if (blockerParts.length > 0) {
                pairs.push([tr('standup.kv_blocker'), blockerParts.join(' · ')]);
            }

            container.append(el('article', { class: 'item' },
                el('div', { class: 'item-head' },
                    el('h4', { class: 'item-title' }, checkin.author_name),
                    Number(checkin.user_id) === Number(user.id) ? el('span', { class: 'badge badge-soft' }, tr('common.you')) : null,
                    el('span', { class: 'badge badge-soft' }, roleLabel(checkin.author_role)),
                    el('span', { class: 'item-meta' }, formatDateTime(checkin.created_at))
                ),
                kv(pairs)
            ));
        });
    }

    /* ---------- Commits y Pull Requests ---------- */

    function renderCommits() {
        var container = byId('commitList');
        if (!container) return;
        clear(container);

        var commits = state.data.commits || [];
        if (commits.length === 0) {
            container.append(emptyMessage(tr('commits.empty')));
            return;
        }

        var user = state.data.user;
        commits.forEach(function (commit) {
            var metaParts = [commit.author_name];
            if (commit.ticket_code) metaParts.push(commit.ticket_code);
            metaParts.push(formatDateTime(commit.created_at));

            var children = [
                el('div', { class: 'item-head' },
                    el('h4', { class: 'item-title' }, el('code', null, commit.branch_name)),
                    el('span', { class: 'item-meta' }, metaParts.join(' · '))
                ),
                el('p', { class: 'item-body' }, commit.message)
            ];

            var synced = Boolean(commit.synced_at && commit.remote_sha);
            children.push(el('p', { class: 'item-meta' },
                synced
                    ? tr('commits.synced_sha', { sha: String(commit.remote_sha).slice(0, 12) })
                    : tr('commits.local_only')
            ));

            if (!synced && (Number(commit.user_id) === Number(user.id) || user.sprint_role === 'teacher')) {
                children.push(el('div', { class: 'item-actions' },
                    el('button', {
                        type: 'button',
                        class: 'btn btn-ghost btn-small',
                        'data-action': 'sync-commit',
                        'data-commit-id': commit.id,
                        'aria-label': tr('commits.sync_aria', { author: commit.author_name })
                    }, tr('commits.sync_button'))
                ));
            }

            container.append(el('article', { class: 'item' }, children));
        });
    }

    function renderPullRequests() {
        var container = byId('prList');
        if (!container) return;
        clear(container);

        var prs = state.data.pull_requests || [];
        if (prs.length === 0) {
            container.append(emptyMessage(tr('commits.pr_empty')));
            return;
        }

        var user = state.data.user;
        prs.forEach(function (pr) {
            var canManage = Number(pr.author_id) === Number(user.id) || user.sprint_role === 'teacher';
            var children = [
                el('div', { class: 'item-head' },
                    el('h4', { class: 'item-title' }, '#' + pr.id + ' · ' + pr.ticket_title),
                    el('span', { class: 'badge badge-soft' }, pr.ticket_code)
                ),
                el('p', { class: 'item-meta' },
                    pr.author_name + ' · ',
                    el('code', null, pr.source_branch),
                    ' → ' + pr.target_branch + ' · ' + formatDateTime(pr.created_at)
                ),
                el('p', { class: 'item-body' }, pr.summary)
            ];
            if (pr.test_notes) {
                children.push(el('p', { class: 'item-body' },
                    el('strong', null, tr('commits.test_notes_label') + ' '),
                    pr.test_notes
                ));
            }

            if (canManage) {
                var selectId = 'pr-status-' + pr.id;
                var select = el('select', { id: selectId, name: 'status' });
                PR_STATUSES.forEach(function (status) {
                    select.append(el('option', { value: status.key }, status.label));
                });
                select.value = pr.status;

                children.push(el('form', { class: 'inline-form pr-status-form', 'data-pr-id': pr.id },
                    el('div', { class: 'field' },
                        el('label', { for: selectId }, tr('commits.pr_status_label', { id: pr.id })),
                        select
                    ),
                    el('button', { type: 'submit', class: 'btn btn-primary btn-small' }, tr('commits.update_status'))
                ));
            } else {
                children.push(el('p', { class: 'item-meta' }, el('strong', null, tr('commits.status_label') + ': '), prStatusLabel(pr.status)));
            }

            container.append(el('article', { class: 'item' }, children));
        });
    }

    /* ---------- Chat ---------- */

    function updateChatChannelLabel() {
        var label = byId('chatChannelName');
        if (label) label.textContent = CHANNEL_LABELS[state.channel] || state.channel;
    }

    function renderChatMessages() {
        var container = byId('chatMessages');
        if (!container) return;
        clear(container);

        if (state.messages.length === 0) {
            container.append(el('li', { class: 'empty' }, tr('chat.empty')));
            return;
        }

        state.messages.forEach(function (message) {
            container.append(el('li', { class: 'chat-message' },
                el('div', { class: 'item-head' },
                    el('strong', { class: 'chat-author' }, message.author_name),
                    el('span', { class: 'badge badge-soft' }, roleLabel(message.author_role)),
                    el('time', { class: 'item-meta', datetime: String(message.created_at || '').replace(' ', 'T') }, formatDateTime(message.created_at))
                ),
                el('p', { class: 'chat-body' }, message.body)
            ));
        });
        container.scrollTop = container.scrollHeight;
    }

    async function loadMessages() {
        var channel = state.channel;
        var response = await window.Api.messages(channel);
        if (state.channel !== channel) return;
        state.messages = response.messages || [];
        renderChatMessages();
    }

    /* ---------- Equipo y modo ---------- */

    function renderOwnMode() {
        var user = state.data.user;
        var description = byId('modeDescription');
        if (description) {
            description.textContent = user.learning_mode === 'guided'
                ? tr('mode.guided_desc')
                : tr('mode.free_desc');
        }

        var controls = byId('modeControls');
        var lockNote = byId('modeLockNote');
        if (controls) {
            clear(controls);
            var lockedForStudent = user.learning_mode !== undefined && user.sprint_role !== 'teacher' && Number(user.mode_locked_by_teacher) === 1;
            [
                { key: 'guided', label: tr('mode.guided') },
                { key: 'free', label: tr('mode.free') }
            ].forEach(function (option) {
                var active = user.learning_mode === option.key;
                var button = el('button', {
                    type: 'button',
                    class: 'btn btn-small mode-btn' + (active ? ' is-active' : ''),
                    'aria-pressed': active ? 'true' : 'false',
                    disabled: lockedForStudent ? true : null
                }, option.label);
                button.addEventListener('click', function () {
                    if (active) return;
                    runAction(button, async function () {
                        var response = await window.Api.setMode(option.key);
                        showStatus(response.message || tr('app.mode_updated_fallback'));
                        await reloadData();
                    });
                });
                controls.append(button);
            });
        }

        if (lockNote) {
            var locked = Number(user.mode_locked_by_teacher) === 1;
            if (!locked) {
                lockNote.hidden = true;
                lockNote.textContent = '';
            } else if (user.sprint_role === 'teacher') {
                lockNote.hidden = false;
                lockNote.textContent = tr('equipo.locked_note_teacher');
            } else {
                lockNote.hidden = false;
                lockNote.textContent = tr('equipo.locked_note_student');
            }
        }
    }

    function renderTeam() {
        var container = byId('teamList');
        if (!container) return;
        clear(container);

        var user = state.data.user;
        if (user.sprint_role === 'teacher') {
            container.append(el('p', { class: 'form-hint' }, tr('equipo.team_help_teacher')));

            state.data.team.forEach(function (member) {
                var modeId = 'member-mode-' + member.id;
                var lockId = 'member-lock-' + member.id;
                var locked = Number(member.mode_locked_by_teacher) === 1;

                var modeSelect = el('select', { id: modeId, name: 'mode' },
                    el('option', { value: 'guided' }, tr('mode.guided_short')),
                    el('option', { value: 'free' }, tr('mode.free_short'))
                );
                modeSelect.value = member.learning_mode === 'free' ? 'free' : 'guided';

                var lockInput = el('input', { type: 'checkbox', id: lockId, name: 'lock' });
                lockInput.checked = locked;

                container.append(el('article', { class: 'item' },
                    el('div', { class: 'item-head' },
                        el('h4', { class: 'item-title' }, member.name),
                        Number(member.id) === Number(user.id) ? el('span', { class: 'badge badge-soft' }, tr('common.you')) : null,
                        el('span', { class: 'badge badge-soft' }, roleLabel(member.sprint_role)),
                        el('span', { class: 'item-meta' }, member.email || '')
                    ),
                    el('p', { class: 'item-meta' },
                        tr('equipo.mode_current', {
                            mode: member.learning_mode === 'free' ? tr('mode.free_short') : tr('mode.guided_short'),
                            lock: locked ? tr('equipo.lock_on') : tr('equipo.lock_off')
                        })
                    ),
                    el('form', { class: 'member-form', 'data-user-id': member.id },
                        el('div', { class: 'field' },
                            el('label', { for: modeId }, tr('equipo.mode_label_for', { name: member.name })),
                            modeSelect
                        ),
                        el('div', { class: 'field checkbox-field' },
                            lockInput,
                            el('label', { for: lockId }, tr('equipo.lock_label_for', { name: member.name }))
                        ),
                        el('button', { type: 'submit', class: 'btn btn-primary btn-small' }, tr('equipo.apply'))
                    )
                ));
            });
        } else {
            container.append(el('p', { class: 'form-hint' }, tr('equipo.team_help_student')));
            var list = el('ul', { class: 'member-list' });
            state.data.team.forEach(function (member) {
                list.append(el('li', { class: 'item member-item' },
                    el('span', { class: 'item-title' }, member.name),
                    Number(member.id) === Number(user.id) ? el('span', { class: 'badge badge-soft' }, tr('common.you')) : null,
                    el('span', { class: 'badge badge-soft' }, roleLabel(member.sprint_role))
                ));
            });
            container.append(list);
        }
    }

    /* ---------- Cierre de jornada ---------- */

    function renderCloseDay() {
        var list = byId('closeChecklist');
        var hint = byId('closeHint');
        var button = byId('closeDayButton');
        if (!list || !hint || !button) return;
        clear(list);

        var data = state.data;
        var user = data.user;
        var rank = STEP_RANK[user.daily_step];
        if (rank === undefined) rank = 0;
        var guided = user.learning_mode === 'guided';

        var checks = [
            {
                done: Boolean(data.today_checkin),
                text: tr('cierre.check_standup')
            },
            {
                done: (data.tickets || []).some(function (ticket) {
                    return Number(ticket.assignee_id) === Number(user.id)
                        && ['in_progress', 'in_review', 'done'].indexOf(ticket.status) !== -1;
                }),
                text: tr('cierre.check_ticket')
            },
            {
                done: (data.commits || []).some(function (commit) { return Number(commit.user_id) === Number(user.id); }),
                text: tr('cierre.check_commit')
            },
            {
                done: (data.pull_requests || []).some(function (pr) { return Number(pr.author_id) === Number(user.id); }),
                text: tr('cierre.check_pr')
            },
            {
                done: guided ? rank >= 4 : true,
                text: guided ? tr('cierre.check_guided') : tr('cierre.check_free')
            }
        ];

        checks.forEach(function (check) {
            list.append(el('li', { class: 'check-item ' + (check.done ? 'check-done' : 'check-pending') },
                el('span', { class: 'check-icon', 'aria-hidden': 'true' }, check.done ? '✓' : '·'),
                el('span', { class: 'check-text' }, check.text),
                el('span', { class: 'check-state' }, check.done ? tr('state.done') : tr('state.pending'))
            ));
        });

        var completed = user.daily_step === 'completed';
        var canClose = !completed && (!guided || rank >= 4);
        button.disabled = !canClose;
        button.removeAttribute('aria-busy');
        button.textContent = completed ? tr('cierre.closed') : tr('cierre.close');

        if (completed) {
            hint.textContent = tr('cierre.hint_completed');
        } else if (guided && rank < 4) {
            hint.textContent = tr('cierre.hint_guided_pending', { step: STEP_LABELS[user.daily_step] || user.daily_step });
        } else if (guided) {
            hint.textContent = tr('cierre.hint_guided_ready');
        } else {
            hint.textContent = tr('cierre.hint_free');
        }
    }

    /* ---------- Guia pas a pas ---------- */

    function guideTrack() {
        if (state.data && state.data.user && state.data.user.sprint_role === 'teacher') return 'teacher';
        return 'student';
    }

    function guideSteps() {
        return GUIDE_STEPS[guideTrack()];
    }

    function guideAutoEnabled() {
        return Boolean(state.data && state.data.user && Number(state.data.user.assistant_enabled) === 1);
    }

    function clearGuideHighlight() {
        document.querySelectorAll('.guide-focus').forEach(function (node) {
            node.classList.remove('guide-focus');
        });
    }

    function renderGuideAutoState() {
        var pref = byId('guidePref');
        var note = byId('guideAutoNote');
        var enabled = guideAutoEnabled();
        if (pref) pref.textContent = enabled ? tr('guide.dismiss') : tr('guide.enable_auto');
        if (note) note.hidden = enabled;
    }

    function renderGuideStep() {
        var steps = guideSteps();
        if (!steps.length) return;
        if (state.guideStep < 0) state.guideStep = 0;
        if (state.guideStep >= steps.length) state.guideStep = steps.length - 1;

        var step = steps[state.guideStep];
        var number = state.guideStep + 1;
        var prefix = 'guide.' + guideTrack() + '.' + number + '.';

        var card = byId('guideCard');
        if (!card) return;
        card.hidden = false;

        var role = byId('guideRole');
        if (role) role.textContent = tr(guideTrack() === 'teacher' ? 'guide.role_teacher' : 'guide.role_student');
        var progress = byId('guideProgress');
        if (progress) progress.textContent = tr('guide.progress', { current: number, total: steps.length });
        var title = byId('guideTitle');
        if (title) title.textContent = tr(prefix + 'title');
        var body = byId('guideBody');
        if (body) body.textContent = tr(prefix + 'body');
        var analogy = byId('guideAnalogy');
        if (analogy) analogy.textContent = tr(prefix + 'analogy');

        var back = byId('guideBack');
        if (back) back.hidden = state.guideStep === 0;
        var next = byId('guideNext');
        if (next) next.textContent = state.guideStep === steps.length - 1 ? tr('guide.finish') : tr('guide.next');

        renderGuideAutoState();

        clearGuideHighlight();
        if (step.view && VIEWS.indexOf(step.view) !== -1) {
            activateView(step.view, false);
        }
        if (step.target) {
            var target = byId(step.target);
            if (target) {
                target.classList.add('guide-focus');
                if (typeof target.scrollIntoView === 'function') {
                    var reduce = false;
                    try {
                        reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    } catch (error) {
                        reduce = false;
                    }
                    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
                }
            }
        }
    }

    function goToGuideStep(index) {
        state.guideStep = index;
        renderGuideStep();
        var back = byId('guideBack');
        var next = byId('guideNext');
        if (back && back.hidden && document.activeElement === back && next) {
            next.focus();
        }
    }

    function openGuide(moveFocus) {
        if (!state.data) return;
        if (!guideSteps().length) return;
        state.guideOpen = true;
        state.guideStep = 0;
        renderGuideStep();
        if (moveFocus) {
            var title = byId('guideTitle');
            if (title) {
                try { title.focus({ preventScroll: true }); } catch (error) { title.focus(); }
            }
        }
    }

    function closeGuide(returnFocus) {
        if (!state.guideOpen) return;
        state.guideOpen = false;
        state.guideStep = 0;
        clearGuideHighlight();
        var card = byId('guideCard');
        if (card) card.hidden = true;
        if (returnFocus) {
            var button = byId('guideButton');
            if (button) button.focus();
        }
    }

    function stepGuide(delta) {
        var steps = guideSteps();
        var target = state.guideStep + delta;
        if (target >= steps.length) {
            closeGuide(true);
            return;
        }
        if (target < 0) return;
        goToGuideStep(target);
    }

    async function handleGuidePref() {
        var button = byId('guidePref');
        var enable = !guideAutoEnabled();
        await runAction(button, async function () {
            await window.Api.setAssistant(enable);
            if (state.data && state.data.user) {
                state.data.user.assistant_enabled = enable ? 1 : 0;
            }
            renderGuideAutoState();
            showStatus(enable ? tr('guide.auto_on_status') : tr('guide.auto_off_status'));
        });
    }

    /* ---------- Acciones ---------- */

    async function reloadData() {
        var data = await window.Api.bootstrap();
        state.data = data;
        renderData();
    }

    function setTicketPanel(open, moveFocus) {
        var panel = byId('newTicketPanel');
        var toggle = byId('toggleTicketForm');
        if (!panel || !toggle) return;
        panel.hidden = !open;
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
            var title = byId('ticketTitle');
            if (title) title.focus();
        } else if (moveFocus && toggle) {
            toggle.focus();
        }
    }

    async function handleTicketCreate(event) {
        event.preventDefault();
        var form = event.currentTarget;
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        var button = form.querySelector('button[type="submit"]');
        await runAction(button, async function () {
            var fd = new FormData(form);
            var assigneeRaw = String(fd.get('assignee_id') || '');
            var response = await window.Api.createTicket({
                title: String(fd.get('title') || '').trim(),
                acceptance_criteria: String(fd.get('acceptance_criteria') || '').trim() || null,
                story_points: Number(fd.get('story_points')),
                status: String(fd.get('status') || 'todo'),
                assignee_id: assigneeRaw === '' ? null : Number(assigneeRaw)
            });
            form.reset();
            setTicketPanel(false, false);
            showStatus(response.message || tr('app.ticket_created_fallback'));
            await reloadData();
            var toggle = byId('toggleTicketForm');
            if (toggle) toggle.focus();
        });
    }

    async function handleTicketUpdate(event, form) {
        event.preventDefault();
        var ticketId = Number(form.getAttribute('data-ticket-id'));
        if (!ticketId) {
            showAlert(tr('app.ticket_identify_error'));
            return;
        }
        var statusSelect = form.querySelector('select[name="status"]');
        var assigneeSelect = form.querySelector('select[name="assignee_id"]');
        var button = form.querySelector('button[type="submit"]');
        await runAction(button, async function () {
            var payload = { id: ticketId };
            if (statusSelect) payload.status = statusSelect.value;
            if (assigneeSelect) {
                payload.assignee_id = assigneeSelect.value === '' ? null : Number(assigneeSelect.value);
            }
            var response = await window.Api.updateTicket(payload);
            showStatus(response.message || tr('app.ticket_updated_fallback'));
            await reloadData();
        });
    }

    async function handleStandupSubmit(event) {
        event.preventDefault();
        var form = event.currentTarget;
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        var button = form.querySelector('button[type="submit"]');
        await runAction(button, async function () {
            var fd = new FormData(form);
            var blockedRaw = String(fd.get('blocked_ticket_id') || '');
            var response = await window.Api.dailyCheckin({
                yesterday_text: String(fd.get('yesterday_text') || '').trim(),
                today_text: String(fd.get('today_text') || '').trim(),
                blocker_text: String(fd.get('blocker_text') || '').trim() || null,
                blocked_ticket_id: blockedRaw === '' ? null : Number(blockedRaw)
            });
            state.standupPrefilled = false;
            showStatus(response.message || tr('app.standup_saved_fallback'));
            await reloadData();
        });
    }

    async function handleCommitSubmit(event) {
        event.preventDefault();
        var form = event.currentTarget;
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        var button = form.querySelector('button[type="submit"]');
        await runAction(button, async function () {
            var fd = new FormData(form);
            var ticketRaw = String(fd.get('ticket_id') || '');
            var response = await window.Api.createCommit({
                branch_name: String(fd.get('branch_name') || '').trim(),
                ticket_id: ticketRaw === '' ? null : Number(ticketRaw),
                message: String(fd.get('message') || '').trim()
            });
            form.reset();
            showStatus(response.message || tr('app.commit_saved_fallback'));
            await reloadData();
        });
    }

    async function handleCommitSync(button) {
        var commitId = Number(button.getAttribute('data-commit-id'));
        if (!commitId) return;
        await runAction(button, async function () {
            var response = await window.Api.syncCommit(commitId);
            showStatus(response.message || tr('app.commit_synced_fallback'));
            await reloadData();
        });
    }

    async function handlePrSubmit(event) {
        event.preventDefault();
        var form = event.currentTarget;
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        var button = form.querySelector('button[type="submit"]');
        await runAction(button, async function () {
            var fd = new FormData(form);
            var response = await window.Api.createPr({
                ticket_id: Number(fd.get('ticket_id')),
                source_branch: String(fd.get('source_branch') || '').trim(),
                target_branch: String(fd.get('target_branch') || '').trim(),
                summary: String(fd.get('summary') || '').trim(),
                test_notes: String(fd.get('test_notes') || '').trim() || null
            });
            form.reset();
            showStatus(response.message || tr('app.pr_created_fallback'));
            await reloadData();
        });
    }

    async function handlePrUpdate(event, form) {
        event.preventDefault();
        var prId = Number(form.getAttribute('data-pr-id'));
        var select = form.querySelector('select[name="status"]');
        var button = form.querySelector('button[type="submit"]');
        if (!prId || !select) return;
        await runAction(button, async function () {
            var response = await window.Api.updatePr(prId, select.value);
            showStatus(response.message || tr('app.pr_updated_fallback'));
            await reloadData();
        });
    }

    async function handleChatSubmit(event) {
        event.preventDefault();
        var form = event.currentTarget;
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        var button = form.querySelector('button[type="submit"]');
        var textarea = byId('chatBody');
        var body = textarea ? textarea.value.trim() : '';
        if (!body) {
            if (textarea) textarea.focus();
            return;
        }
        await runAction(button, async function () {
            var response = await window.Api.sendMessage(state.channel, body);
            if (textarea) textarea.value = '';
            showStatus(response.message || tr('app.message_sent_fallback'));
            await loadMessages();
            if (textarea) textarea.focus();
        });
    }

    async function handleMemberSubmit(event, form) {
        event.preventDefault();
        var userId = Number(form.getAttribute('data-user-id'));
        var modeSelect = form.querySelector('select[name="mode"]');
        var lockInput = form.querySelector('input[name="lock"]');
        var button = form.querySelector('button[type="submit"]');
        if (!userId || !modeSelect || !lockInput) return;

        var member = (state.data.team || []).find(function (item) {
            return Number(item.id) === userId;
        });

        await runAction(button, async function () {
            var response = await window.Api.setMode(modeSelect.value, userId, lockInput.checked);
            showStatus(response.message
                ? tr('mode.member_updated', { name: member ? member.name : tr('mode.fallback_user') })
                : tr('mode.member_updated_generic'));
            await reloadData();
        });
    }

    async function handleLogout() {
        var button = byId('logoutButton');
        await runAction(button, async function () {
            try {
                await window.Api.logout();
            } catch (error) {
                if (!error || error.status !== 401) throw error;
            }
            window.location.assign('login.php');
        });
    }

    async function refreshDataWithStatus(button, message) {
        await runAction(button, async function () {
            await reloadData();
            showStatus(message);
        });
    }

    /* ---------- Eventos ---------- */

    function bindEvents() {
        var logoutButton = byId('logoutButton');
        if (logoutButton) logoutButton.addEventListener('click', handleLogout);

        var guideButton = byId('guideButton');
        if (guideButton) {
            guideButton.addEventListener('click', function () {
                openGuide(true);
            });
        }
        var guideClose = byId('guideClose');
        if (guideClose) {
            guideClose.addEventListener('click', function () {
                closeGuide(true);
            });
        }
        var guideNext = byId('guideNext');
        if (guideNext) {
            guideNext.addEventListener('click', function () {
                stepGuide(1);
            });
        }
        var guideBack = byId('guideBack');
        if (guideBack) {
            guideBack.addEventListener('click', function () {
                stepGuide(-1);
            });
        }
        var guidePref = byId('guidePref');
        if (guidePref) {
            guidePref.addEventListener('click', function () {
                handleGuidePref();
            });
        }
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && state.guideOpen) {
                var card = byId('guideCard');
                var inside = Boolean(card && card.contains(document.activeElement));
                closeGuide(inside);
                event.preventDefault();
            }
        });

        var refreshDataButton = byId('refreshData');
        if (refreshDataButton) {
            refreshDataButton.addEventListener('click', function () {
                refreshDataWithStatus(refreshDataButton, tr('app.data_refreshed'));
            });
        }

        var toggleTicket = byId('toggleTicketForm');
        if (toggleTicket) {
            toggleTicket.addEventListener('click', function () {
                var panel = byId('newTicketPanel');
                setTicketPanel(panel ? panel.hidden : true, true);
            });
        }
        var cancelTicket = byId('cancelTicketForm');
        if (cancelTicket) {
            cancelTicket.addEventListener('click', function () {
                setTicketPanel(false, true);
            });
        }

        var ticketForm = byId('ticketForm');
        if (ticketForm) ticketForm.addEventListener('submit', handleTicketCreate);

        var refreshBoardButton = byId('refreshBoard');
        if (refreshBoardButton) {
            refreshBoardButton.addEventListener('click', function () {
                refreshDataWithStatus(refreshBoardButton, tr('app.board_refreshed'));
            });
        }

        var kanban = byId('kanbanBoard');
        if (kanban) {
            kanban.addEventListener('submit', function (event) {
                var target = event.target;
                if (target && target.classList && target.classList.contains('ticket-form')) {
                    handleTicketUpdate(event, target);
                }
            });
        }

        var standupForm = byId('standupForm');
        if (standupForm) standupForm.addEventListener('submit', handleStandupSubmit);

        var commitForm = byId('commitForm');
        if (commitForm) commitForm.addEventListener('submit', handleCommitSubmit);

        var commitList = byId('commitList');
        if (commitList) {
            commitList.addEventListener('click', function (event) {
                var target = event.target;
                var button = target && target.closest ? target.closest('button[data-action="sync-commit"]') : null;
                if (button && commitList.contains(button)) {
                    handleCommitSync(button);
                }
            });
        }

        var prForm = byId('prForm');
        if (prForm) prForm.addEventListener('submit', handlePrSubmit);

        var prList = byId('prList');
        if (prList) {
            prList.addEventListener('submit', function (event) {
                var target = event.target;
                if (target && target.classList && target.classList.contains('pr-status-form')) {
                    handlePrUpdate(event, target);
                }
            });
        }

        var channelSelect = byId('chatChannel');
        if (channelSelect) {
            channelSelect.addEventListener('change', function () {
                state.channel = channelSelect.value;
                updateChatChannelLabel();
                loadMessages().catch(handleError);
            });
        }
        var refreshChat = byId('refreshChat');
        if (refreshChat) {
            refreshChat.addEventListener('click', function () {
                runAction(refreshChat, async function () {
                    await loadMessages();
                    showStatus(tr('app.messages_refreshed'));
                });
            });
        }
        var chatForm = byId('chatForm');
        if (chatForm) chatForm.addEventListener('submit', handleChatSubmit);

        var teamList = byId('teamList');
        if (teamList) {
            teamList.addEventListener('submit', function (event) {
                var target = event.target;
                if (target && target.classList && target.classList.contains('member-form')) {
                    handleMemberSubmit(event, target);
                }
            });
        }

        var closeDayButton = byId('closeDayButton');
        if (closeDayButton) {
            closeDayButton.addEventListener('click', function () {
                runAction(closeDayButton, async function () {
                    var response = await window.Api.closeDay();
                    showStatus(response.message || tr('app.day_closed_fallback'));
                    await reloadData();
                });
            });
        }

        window.addEventListener('hashchange', function () {
            var view = viewFromHash();
            if (!view) return;
            activateView(view, true);
        });
    }

    /* ---------- Arranque ---------- */

    async function init() {
        bindEvents();
        updateChatChannelLabel();
        activateView(viewFromHash() || 'resumen', false);

        try {
            state.data = await window.Api.bootstrap();
            state.standupPrefilled = false;
            renderData();
            await loadMessages();
            if (guideAutoEnabled()) {
                openGuide(false);
            }
        } catch (error) {
            handleError(error);
            var root = byId('resumenContent');
            if (root) {
                root.removeAttribute('aria-busy');
                clear(root);
                root.append(emptyMessage(tr('app.load_error')));
            }
        }
    }

    init();
})();
