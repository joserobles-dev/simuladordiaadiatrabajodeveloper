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
        guideStep: 0,
        training: {
            open: false,
            offerOpen: false,
            index: null,
            case: null,
            solved: false,
            already: false,
            lastId: null,
            solvedIds: {},
            loaded: false,
            userId: null,
            sentKey: null
        },
        reset: {
            open: false,
            busy: false,
            trigger: null
        }
    };

    var VIEWS = ['resumen', 'tablero', 'standup', 'commits', 'chat', 'equipo', 'cierre', 'admin'];
    var VIEW_TITLES = {
        resumen: 'nav.resumen',
        tablero: 'nav.tablero',
        standup: 'nav.standup',
        commits: 'nav.commits',
        chat: 'nav.chat',
        equipo: 'nav.equipo',
        cierre: 'nav.cierre',
        admin: 'nav.admin'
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
        if (view === 'admin' && state.data && !(state.data.user && Number(state.data.user.is_superadmin) === 1)) {
            view = 'resumen';
        }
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
        renderAdmin();
        renderGuideAutoState();
        refreshTrainingHighlight();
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
                        id: 'commit-sync-' + commit.id,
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
        verifyTrainingOutcome();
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
                    'data-mode': option.key,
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

    /* ---------- Administracio (superadmin) ---------- */

    function renderAdmin() {
        var usersRoot = byId('adminUsers');
        var sprintsRoot = byId('adminSprints');
        if (!usersRoot || !sprintsRoot) return;
        clear(usersRoot);
        clear(sprintsRoot);

        var data = state.data;
        var admin = data && data.admin && typeof data.admin === 'object'
            ? data.admin
            : { users: [], sprints: [] };
        var users = Array.isArray(admin.users) ? admin.users : [];
        var sprints = Array.isArray(admin.sprints) ? admin.sprints : [];

        if (users.length === 0) {
            usersRoot.append(emptyMessage(tr('admin.no_users')));
        } else {
            users.forEach(function (member) {
                usersRoot.append(renderAdminUser(member, data.user));
            });
        }

        if (sprints.length === 0) {
            sprintsRoot.append(emptyMessage(tr('admin.no_sprints')));
        } else {
            sprints.forEach(function (sprint) {
                sprintsRoot.append(renderAdminSprint(sprint));
            });
        }
    }

    function renderAdminUser(member, currentUser) {
        var isSelf = Number(member.id) === Number(currentUser.id);
        var prefix = 'admin-user-' + member.id + '-';
        var nameId = prefix + 'name';
        var roleId = prefix + 'role';
        var modeId = prefix + 'mode';
        var superId = prefix + 'super';
        var passId = prefix + 'password';
        var passConfirmId = prefix + 'password-confirm';

        var nameInput = el('input', {
            type: 'text', id: nameId, name: 'name', required: true,
            minlength: '2', maxlength: '100', autocomplete: 'off'
        });
        nameInput.value = member.name || '';

        var roleSelect = el('select', { id: roleId, name: 'sprint_role' },
            el('option', { value: 'teacher' }, roleLabel('teacher')),
            el('option', { value: 'product_owner' }, roleLabel('product_owner')),
            el('option', { value: 'tech_lead' }, roleLabel('tech_lead')),
            el('option', { value: 'frontend' }, roleLabel('frontend')),
            el('option', { value: 'backend' }, roleLabel('backend')),
            el('option', { value: 'qa' }, roleLabel('qa'))
        );
        roleSelect.value = member.sprint_role;
        if (isSelf) roleSelect.disabled = true;

        var modeSelect = el('select', { id: modeId, name: 'learning_mode' },
            el('option', { value: 'guided' }, tr('mode.guided_short')),
            el('option', { value: 'free' }, tr('mode.free_short'))
        );
        modeSelect.value = member.learning_mode === 'free' ? 'free' : 'guided';

        var superInput = el('input', { type: 'checkbox', id: superId, name: 'is_superadmin' });
        superInput.checked = Number(member.is_superadmin) === 1;
        if (isSelf) superInput.disabled = true;

        var syncSuper = function () {
            if (isSelf) {
                superInput.checked = Number(member.is_superadmin) === 1;
                superInput.disabled = true;
                return;
            }
            if (roleSelect.value !== 'teacher') {
                superInput.checked = false;
                superInput.disabled = true;
            } else {
                superInput.disabled = false;
            }
        };
        roleSelect.addEventListener('change', syncSuper);
        syncSuper();

        var passInput = el('input', {
            type: 'password', id: passId, name: 'new_password',
            minlength: '10', maxlength: '200', autocomplete: 'new-password'
        });
        var passConfirmInput = el('input', {
            type: 'password', id: passConfirmId, name: 'new_password_confirm',
            minlength: '10', maxlength: '200', autocomplete: 'new-password'
        });

        var actions = el('div', { class: 'admin-form-actions field-wide' },
            el('button', { type: 'submit', class: 'btn btn-primary btn-small' }, tr('admin.save_member')),
            isSelf ? null : el('button', {
                type: 'button',
                class: 'btn btn-small btn-danger-outline admin-delete-user',
                'data-user-id': member.id,
                'data-user-name': member.name || ''
            }, tr('admin.delete_user'))
        );

        var form = el('form', {
            class: 'admin-user-form form-grid',
            'data-user-id': member.id,
            'aria-label': tr('admin.member_edit_title', { name: member.name || '' })
        },
            el('div', { class: 'field' },
                el('label', { for: nameId }, tr('admin.name')),
                nameInput
            ),
            el('div', { class: 'field' },
                el('label', { for: roleId }, tr('admin.role')),
                roleSelect
            ),
            el('div', { class: 'field' },
                el('label', { for: modeId }, tr('admin.mode')),
                modeSelect
            ),
            el('div', { class: 'field checkbox-field field-wide admin-check' },
                superInput,
                el('label', { for: superId }, tr('admin.is_superadmin'))
            ),
            el('div', { class: 'field' },
                el('label', { for: passId }, tr('admin.new_password')),
                passInput
            ),
            el('div', { class: 'field' },
                el('label', { for: passConfirmId }, tr('admin.new_password_confirm')),
                passConfirmInput
            ),
            el('p', { class: 'form-hint field-wide' }, tr('admin.reset_password_title')),
            isSelf ? el('p', { class: 'form-hint field-wide' }, tr('admin.you_superadmin')) : null,
            actions
        );

        var head = [
            el('h4', { class: 'item-title' }, member.name || ''),
            isSelf ? el('span', { class: 'badge badge-soft' }, tr('common.you')) : null,
            Number(member.is_superadmin) === 1 ? el('span', { class: 'badge' }, tr('admin.superadmin_badge')) : null,
            el('span', { class: 'badge badge-soft' }, roleLabel(member.sprint_role)),
            el('span', { class: 'item-meta' }, member.email || '')
        ];
        if (member.created_at) {
            head.push(el('span', { class: 'item-meta' }, tr('admin.member_created_at', {
                date: formatDateTime(member.created_at)
            })));
        }

        return el('article', { class: 'item admin-item' },
            el('div', { class: 'item-head' }, head),
            form
        );
    }

    function renderAdminSprint(sprint) {
        var dayText = (sprint.day !== null && sprint.day !== undefined)
            ? tr('admin.sprint_day', { day: sprint.day })
            : tr('admin.sprint_out_of_range');
        var isActive = sprint.status === 'active';
        var children = [
            el('div', { class: 'item-head' },
                el('h4', { class: 'item-title' }, sprint.name || ''),
                el('span', { class: 'badge' + (isActive ? '' : ' badge-soft') }, SPRINT_STATUS_LABELS[sprint.status] || sprint.status)
            ),
            el('p', { class: 'item-meta' }, tr('admin.sprint_dates', {
                starts: sprint.starts_on || '-',
                ends: sprint.ends_on || '-'
            }) + ' - ' + dayText),
            el('p', { class: 'item-body' }, tr('admin.sprint_goal_label', {
                goal: sprint.goal || tr('admin.no_goal')
            }))
        ];
        if (!isActive) {
            children.push(el('div', { class: 'item-actions' },
                el('button', {
                    type: 'button',
                    class: 'btn btn-primary btn-small admin-activate-sprint',
                    'data-sprint-id': sprint.id
                }, tr('admin.activate_sprint'))
            ));
        }
        return el('article', { class: 'item admin-item admin-sprint-item' }, children);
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
        var reactivate = byId('guideReactivate');
        var enabled = guideAutoEnabled();
        if (pref) pref.textContent = enabled ? tr('guide.dismiss') : tr('guide.enable_auto');
        if (note) note.hidden = enabled;
        if (reactivate) reactivate.hidden = enabled || !state.data;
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
        if (state.reset.open) return;
        if (!guideSteps().length) return;
        if (state.training.offerOpen) closeTrainingOffer(false);
        if (state.training.open) closeTraining(false);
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
            closeGuide(false);
            if (!openTrainingOffer()) {
                var button = byId('guideButton');
                if (button) button.focus();
            }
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

    async function handleReactivateGuide() {
        var button = byId('guideReactivate');
        await runAction(button, async function () {
            await window.Api.setAssistant(true);
            if (state.data && state.data.user) {
                state.data.user.assistant_enabled = 1;
            }
            renderGuideAutoState();
            showStatus(tr('guide.auto_on_status'));
            var guideButton = byId('guideButton');
            if (guideButton) focusTrainingNode(guideButton);
        });
    }

    /* ---------- Mode training ---------- */

    var TRAINING_STORAGE_KEY = 'sim-training-v1';

    function trainingAvailable() {
        return Boolean(window.TrainingCases && typeof window.TrainingCases.all === 'function');
    }

    function trainingCases() {
        return trainingAvailable() ? window.TrainingCases.all() : [];
    }

    function trainingTotal() {
        return trainingAvailable() ? (window.TrainingCases.total || trainingCases().length) : 200;
    }

    function trainingAppState() {
        return { channel: state.channel, messages: state.messages };
    }

    function loadTrainingProgress(userId) {
        var t = state.training;
        var uid = userId === undefined || userId === null ? null : String(userId);
        if (t.loaded && t.userId === uid) return;
        t.loaded = true;
        t.userId = uid;
        t.solvedIds = {};
        t.lastId = null;
        if (uid === null) return;
        try {
            var raw = window.localStorage.getItem(TRAINING_STORAGE_KEY + ':' + uid);
            if (raw) {
                var parsed = JSON.parse(raw);
                if (parsed && parsed.solved && typeof parsed.solved === 'object') {
                    Object.keys(parsed.solved).forEach(function (id) {
                        if (parsed.solved[id]) t.solvedIds[id] = true;
                    });
                }
                if (parsed && typeof parsed.lastId === 'string') t.lastId = parsed.lastId;
            }
        } catch (error) {
            t.solvedIds = {};
            t.lastId = null;
        }
    }

    function saveTrainingProgress() {
        var t = state.training;
        if (!t.userId) return;
        try {
            window.localStorage.setItem(TRAINING_STORAGE_KEY + ':' + t.userId, JSON.stringify({
                solved: t.solvedIds,
                lastId: t.lastId || null
            }));
        } catch (error) {
            // Si el navegador bloqueja l'emmagatzematge, el training continua en memòria.
        }
    }

    function trainingSolvedCount() {
        return Object.keys(state.training.solvedIds).length;
    }

    function trainingResolve(spec) {
        if (!trainingAvailable() || !spec || !state.data) return null;
        return window.TrainingCases.resolve(spec, state.data, trainingAppState());
    }

    function trainingSpecIndex(id) {
        var cases = trainingCases();
        for (var i = 0; i < cases.length; i++) {
            if (cases[i].id === id) return i;
        }
        return -1;
    }

    function findTrainingCase(startIndex, skipId) {
        if (!state.data || !trainingAvailable()) return null;
        var cases = trainingCases();
        var total = cases.length;
        if (!total) return null;
        var start = ((startIndex % total) + total) % total;
        for (var offset = 0; offset < total; offset++) {
            var index = (start + offset) % total;
            var spec = cases[index];
            if (skipId && spec.id === skipId) continue;
            if (!window.TrainingCases.isFeasible(spec, state.data)) continue;
            var resolved = trainingResolve(spec);
            if (!resolved) continue;
            return { index: index, resolved: resolved };
        }
        return null;
    }

    function textOrEmpty(value) {
        return String(value === null || value === undefined ? '' : value).trim();
    }

    function sameIdValue(first, second) {
        var a = (first === null || first === undefined || first === '') ? null : Number(first);
        var b = (second === null || second === undefined || second === '') ? null : Number(second);
        return a === b;
    }

    function orNone(value) {
        var text = textOrEmpty(value);
        return text === '' ? tr('common.none') : text;
    }

    function memberNameById(id) {
        if (id === null || id === undefined || id === '') return tr('form.unassigned');
        var team = (state.data && state.data.team) ? state.data.team : [];
        var member = team.find(function (item) { return Number(item.id) === Number(id); });
        return member ? member.name : String(id);
    }

    function ticketLabelById(id) {
        if (id === null || id === undefined || id === '') return tr('common.none');
        var tickets = (state.data && state.data.tickets) ? state.data.tickets : [];
        var ticket = tickets.find(function (item) { return Number(item.id) === Number(id); });
        return ticket ? (ticket.code + ' · ' + ticket.title) : String(id);
    }

    function channelText(channel) {
        return CHANNEL_LABELS[channel] || String(channel || '');
    }

    function modeText(mode) {
        return mode === 'free' ? tr('mode.free') : tr('mode.guided');
    }

    function modeShortText(mode) {
        return mode === 'free' ? tr('mode.free_short') : tr('mode.guided_short');
    }

    function lockText(value) {
        return value ? tr('equipo.lock_on') : tr('equipo.lock_off');
    }

    function trainingExpectedSatisfied(resolved) {
        var data = state.data;
        if (!resolved || !data || !data.user) return false;
        var user = data.user;
        var expected = resolved.expected || {};
        var tickets = data.tickets || [];
        var commits = data.commits || [];
        var prs = data.pull_requests || [];
        var team = data.team || [];
        switch (resolved.kind) {
            case 'create_ticket':
                return tickets.some(function (ticket) {
                    return textOrEmpty(ticket.title) === textOrEmpty(expected.title)
                        && Number(ticket.story_points) === Number(expected.points)
                        && String(ticket.status) === String(expected.status)
                        && sameIdValue(ticket.assignee_id, expected.assignee_id)
                        && textOrEmpty(ticket.acceptance_criteria) === textOrEmpty(expected.criteria);
                });
            case 'update_ticket_status': {
                var statusTicket = tickets.find(function (ticket) {
                    return Number(ticket.id) === Number(expected.ticketId);
                });
                return Boolean(statusTicket && String(statusTicket.status) === String(expected.status));
            }
            case 'assign_ticket': {
                var assignTicket = tickets.find(function (ticket) {
                    return Number(ticket.id) === Number(expected.ticketId);
                });
                return Boolean(assignTicket && sameIdValue(assignTicket.assignee_id, expected.assignee_id));
            }
            case 'standup': {
                var checkin = data.today_checkin;
                if (!checkin) return false;
                return textOrEmpty(checkin.yesterday_text) === textOrEmpty(expected.yesterday_text)
                    && textOrEmpty(checkin.today_text) === textOrEmpty(expected.today_text)
                    && textOrEmpty(checkin.blocker_text) === textOrEmpty(expected.blocker_text)
                    && sameIdValue(checkin.blocked_ticket_id, expected.blocked_ticket_id);
            }
            case 'create_commit':
                return commits.some(function (commit) {
                    return Number(commit.user_id) === Number(user.id)
                        && textOrEmpty(commit.branch_name) === textOrEmpty(expected.branch_name)
                        && textOrEmpty(commit.message) === textOrEmpty(expected.message)
                        && sameIdValue(commit.ticket_id, expected.ticket_id);
                });
            case 'sync_commit': {
                var syncCommit = commits.find(function (commit) {
                    return Number(commit.id) === Number(expected.commitId);
                });
                return Boolean(syncCommit && syncCommit.synced_at && syncCommit.remote_sha);
            }
            case 'create_pr':
                return prs.some(function (pr) {
                    return Number(pr.author_id) === Number(user.id)
                        && sameIdValue(pr.ticket_id, expected.ticket_id)
                        && textOrEmpty(pr.source_branch) === textOrEmpty(expected.source_branch)
                        && textOrEmpty(pr.target_branch) === textOrEmpty(expected.target_branch)
                        && textOrEmpty(pr.summary) === textOrEmpty(expected.summary)
                        && textOrEmpty(pr.test_notes) === textOrEmpty(expected.test_notes);
                });
            case 'update_pr': {
                var statusPr = prs.find(function (pr) { return Number(pr.id) === Number(expected.prId); });
                return Boolean(statusPr && String(statusPr.status) === String(expected.status));
            }
            case 'send_message':
                return state.channel === expected.channel
                    && Array.isArray(state.messages)
                    && state.messages.some(function (message) {
                        return Number(message.user_id) === Number(user.id)
                            && textOrEmpty(message.body) === textOrEmpty(expected.body);
                    });
            case 'own_mode':
                return String(user.learning_mode) === String(expected.mode);
            case 'member_mode': {
                var member = team.find(function (item) {
                    return Number(item.id) === Number(expected.userId);
                });
                return Boolean(member
                    && String(member.learning_mode) === String(expected.mode)
                    && (Number(member.mode_locked_by_teacher) === 1) === Boolean(expected.lock));
            }
            case 'close_day':
                return String(user.daily_step) === 'completed';
            default:
                return false;
        }
    }

    function clearTrainingInvalid() {
        document.querySelectorAll('[aria-invalid="true"]').forEach(function (node) {
            node.removeAttribute('aria-invalid');
        });
    }

    function focusTrainingNode(node) {
        if (!node || typeof node.focus !== 'function') return;
        try {
            node.focus({ preventScroll: false });
        } catch (error) {
            try { node.focus(); } catch (inner) { /* sense foco */ }
        }
    }

    function focusTrainingTarget() {
        var current = state.training.case;
        if (!current) return;
        var mapping = {
            create_ticket: 'ticketTitle',
            standup: 'yesterdayText',
            create_commit: 'commitBranch',
            create_pr: 'prTicket',
            send_message: 'chatChannel',
            close_day: 'closeDayButton'
        };
        if (current.kind === 'own_mode') {
            var modeButton = document.querySelector(
                '#modeControls .mode-btn[data-mode="' + (current.expected ? current.expected.mode : '') + '"]'
            );
            focusTrainingNode(modeButton || byId('trainingTitle'));
            return;
        }
        var id = mapping[current.kind] || current.targetId;
        var target = id ? byId(id) : null;
        if (target && typeof target.focus === 'function' && target.tagName !== 'DIV') {
            focusTrainingNode(target);
            return;
        }
        focusTrainingNode(byId('trainingTitle'));
    }

    function clearTrainingError() {
        var error = byId('trainingError');
        if (error) error.textContent = '';
    }

    function clearTrainingMessages() {
        clearTrainingError();
        var feedback = byId('trainingFeedback');
        if (feedback) feedback.textContent = '';
    }

    function showTrainingFeedback(message) {
        clearTrainingError();
        var feedback = byId('trainingFeedback');
        if (feedback) feedback.textContent = message || '';
    }

    function showTrainingError(message, node) {
        var feedback = byId('trainingFeedback');
        if (feedback) feedback.textContent = '';
        var error = byId('trainingError');
        if (error) error.textContent = message || '';
        clearTrainingInvalid();
        if (node) {
            if (node.tagName !== 'BUTTON') node.setAttribute('aria-invalid', 'true');
            focusTrainingNode(node);
        } else {
            focusTrainingTarget();
        }
    }

    function stopTrainingEvent(event, message, node) {
        event.preventDefault();
        event.stopPropagation();
        showTrainingError(message, node);
    }

    function clearTrainingHighlight() {
        document.querySelectorAll('.training-focus').forEach(function (node) {
            node.classList.remove('training-focus');
        });
    }

    function refreshTrainingHighlight() {
        var t = state.training;
        if (!t.open || !t.case || t.solved) return;
        var target = t.case.targetId ? byId(t.case.targetId) : null;
        if (target && !target.classList.contains('training-focus')) {
            target.classList.add('training-focus');
        }
    }

    function applyTrainingView() {
        var t = state.training;
        clearTrainingHighlight();
        if (!t.open || !t.case) return;
        var current = t.case;
        if (current.view && VIEWS.indexOf(current.view) !== -1) {
            activateView(current.view, false);
        }
        setTicketPanel(Boolean(current.openTicketPanel), false);
        if (current.targetId) {
            var target = byId(current.targetId);
            if (target) {
                target.classList.add('training-focus');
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

    function renderTrainingCard() {
        var t = state.training;
        var card = byId('trainingCard');
        if (!card) return;
        card.hidden = !t.open;
        if (!t.open) return;

        var total = trainingTotal();
        var progress = byId('trainingProgress');
        var stateBadge = byId('trainingState');
        var exampleBadge = byId('trainingExampleBadge');
        var solvedCount = byId('trainingSolvedCount');
        var skipButton = byId('trainingSkip');
        var nextButton = byId('trainingNext');
        var current = t.case;

        if (solvedCount) solvedCount.textContent = tr('training.solved_count', { count: trainingSolvedCount() });

        if (!current) {
            if (progress) progress.textContent = '';
            if (stateBadge) stateBadge.textContent = '';
            if (exampleBadge) exampleBadge.hidden = true;
            var emptyTitle = byId('trainingTitle');
            if (emptyTitle) emptyTitle.textContent = tr('training.badge');
            var emptyInstruction = byId('trainingInstruction');
            if (emptyInstruction) emptyInstruction.textContent = tr('training.unavailable');
            var emptyData = byId('trainingData');
            if (emptyData) clear(emptyData);
            if (skipButton) skipButton.hidden = false;
            if (nextButton) nextButton.hidden = true;
            return;
        }

        if (progress) {
            progress.textContent = tr('training.progress', { current: current.number, total: total });
        }
        if (stateBadge) {
            stateBadge.textContent = t.solved ? tr('training.done_badge') : tr('training.pending_badge');
        }
        if (exampleBadge) exampleBadge.hidden = !current.isExample;
        var title = byId('trainingTitle');
        if (title) title.textContent = current.title;
        var instruction = byId('trainingInstruction');
        if (instruction) instruction.textContent = current.instruction;
        var dataList = byId('trainingData');
        if (dataList) {
            clear(dataList);
            (current.dataRows || []).forEach(function (row) {
                dataList.append(el('dt', null, row.label), el('dd', null, row.value));
            });
        }
        if (skipButton) skipButton.hidden = t.solved;
        if (nextButton) nextButton.hidden = !t.solved;
    }

    function loadTrainingCase(index, resolved) {
        var t = state.training;
        t.open = true;
        t.index = index;
        t.case = resolved;
        t.already = Boolean(resolved.already);
        t.solved = Boolean(resolved.already || t.solvedIds[resolved.id]);
        t.lastId = resolved.id;
        t.sentKey = null;
        if (resolved.already) t.solvedIds[resolved.id] = true;
        saveTrainingProgress();
        clearTrainingInvalid();

        var total = trainingTotal();
        if (resolved.already) {
            showTrainingFeedback(trainingSolvedCount() >= total ? tr('training.all_done') : tr('training.already_done'));
        } else if (t.solved) {
            showTrainingFeedback(trainingSolvedCount() >= total ? tr('training.all_done') : tr('training.success'));
        } else {
            clearTrainingMessages();
        }

        renderTrainingCard();
        applyTrainingView();
    }

    function pickTrainingStart() {
        var t = state.training;
        var cases = trainingCases();
        if (!cases.length) return null;
        if (t.lastId) {
            var lastIndex = trainingSpecIndex(t.lastId);
            if (lastIndex !== -1) {
                var lastSpec = cases[lastIndex];
                if (window.TrainingCases.isFeasible(lastSpec, state.data)) {
                    var lastResolved = trainingResolve(lastSpec);
                    if (lastResolved) return { index: lastIndex, resolved: lastResolved };
                }
                var after = findTrainingCase(lastIndex + 1, null);
                if (after) return after;
            }
        }
        return findTrainingCase(0, null);
    }

    function openTraining(explicitId, moveFocus) {
        if (!trainingAvailable() || !state.data) return;
        loadTrainingProgress(state.data.user ? state.data.user.id : null);
        if (state.guideOpen) closeGuide(false);
        if (state.training.offerOpen) closeTrainingOffer(false);
        var t = state.training;
        t.open = true;
        var card = byId('trainingCard');
        if (card) card.hidden = false;

        var chosen = null;
        if (explicitId) {
            var index = trainingSpecIndex(explicitId);
            if (index !== -1) {
                var spec = trainingCases()[index];
                if (window.TrainingCases.isFeasible(spec, state.data)) {
                    var resolved = trainingResolve(spec);
                    if (resolved) chosen = { index: index, resolved: resolved };
                }
            }
        }
        if (!chosen) chosen = pickTrainingStart();
        if (!chosen) {
            t.case = null;
            t.index = null;
            t.solved = false;
            t.already = false;
            clearTrainingMessages();
            renderTrainingCard();
            if (moveFocus) focusTrainingNode(byId('trainingTitle'));
            return;
        }
        loadTrainingCase(chosen.index, chosen.resolved);
        if (moveFocus) focusTrainingNode(byId('trainingTitle'));
    }

    function closeTraining(returnFocus) {
        var t = state.training;
        if (!t.open) return;
        t.open = false;
        clearTrainingInvalid();
        clearTrainingHighlight();
        var card = byId('trainingCard');
        if (card) card.hidden = true;
        if (returnFocus) {
            var button = byId('trainingButton');
            if (button) focusTrainingNode(button);
        }
    }

    function trainingGo(direction, skipCurrent) {
        var t = state.training;
        if (!t.open || !t.case) return;
        var start = typeof t.index === 'number' ? t.index : 0;
        var skipId = skipCurrent ? t.case.id : null;
        var next = findTrainingCase(start + direction, skipId);
        if (!next) {
            showTrainingFeedback(tr('training.unavailable'));
            return;
        }
        loadTrainingCase(next.index, next.resolved);
        focusTrainingNode(byId('trainingTitle'));
    }

    function restartTraining() {
        var t = state.training;
        if (!t.open) return;
        t.solvedIds = {};
        t.lastId = null;
        t.sentKey = null;
        saveTrainingProgress();
        var first = findTrainingCase(0, null);
        if (!first) {
            t.case = null;
            renderTrainingCard();
            focusTrainingNode(byId('trainingTitle'));
            return;
        }
        loadTrainingCase(first.index, first.resolved);
        focusTrainingNode(byId('trainingTitle'));
    }

    function markTrainingSolved(already) {
        var t = state.training;
        if (!t.case) return;
        t.solved = true;
        if (already) t.already = true;
        t.solvedIds[t.case.id] = true;
        saveTrainingProgress();
        clearTrainingInvalid();
        clearTrainingHighlight();
        var total = trainingTotal();
        if (trainingSolvedCount() >= total) {
            showTrainingFeedback(tr('training.all_done'));
        } else if (already) {
            showTrainingFeedback(tr('training.already_done'));
        } else {
            showTrainingFeedback(tr('training.success'));
        }
        renderTrainingCard();
        var nextButton = byId('trainingNext');
        if (nextButton && !nextButton.hidden) focusTrainingNode(nextButton);
    }

    function verifyTrainingOutcome() {
        var t = state.training;
        if (!t.open || !t.case || t.solved) return;
        if (trainingExpectedSatisfied(t.case)) {
            var already = false;
            if (t.case.kind === 'send_message') {
                var expectedChat = t.case.expected || {};
                var sentKey = state.channel + '|' + textOrEmpty(expectedChat.body);
                already = t.sentKey !== sentKey;
            }
            t.sentKey = null;
            markTrainingSolved(already);
            return;
        }
        if (t.case.kind === 'send_message' && t.case.expected && state.channel === t.case.expected.channel) {
            clearTrainingError();
        }
        refreshTrainingHighlight();
    }

    function trainingOfferCase() {
        if (!trainingAvailable() || !state.data) return null;
        var spec = window.TrainingCases.get('case-001');
        if (!spec) return null;
        return trainingResolve(spec);
    }

    function openTrainingOffer() {
        if (!trainingAvailable() || !state.data) return false;
        var resolved = trainingOfferCase();
        if (!resolved) return false;
        if (state.guideOpen) closeGuide(false);
        state.training.offerOpen = true;
        var body = byId('trainingOfferBody');
        if (body) body.textContent = tr('training.offer_body', { title: resolved.title });
        var card = byId('trainingOffer');
        if (card) card.hidden = false;
        focusTrainingNode(byId('trainingOfferTitle'));
        return true;
    }

    function closeTrainingOffer(returnFocus) {
        var t = state.training;
        if (!t.offerOpen) return;
        t.offerOpen = false;
        var card = byId('trainingOffer');
        if (card) card.hidden = true;
        if (returnFocus) {
            var button = byId('guideButton');
            if (button) focusTrainingNode(button);
        }
    }

    function activeTrainingCase() {
        var t = state.training;
        if (!t.open || !t.case || t.solved) return null;
        return t.case;
    }

    function validateCreateTicketTraining(event, current, form) {
        var titleInput = form.querySelector('#ticketTitle') || byId('ticketTitle');
        var pointsInput = form.querySelector('#ticketPoints') || byId('ticketPoints');
        var statusInput = form.querySelector('#ticketStatus') || byId('ticketStatus');
        var assigneeInput = form.querySelector('#ticketAssignee') || byId('ticketAssignee');
        var criteriaInput = form.querySelector('#ticketCriteria') || byId('ticketCriteria');
        var expected = current.expected;

        var titleValue = textOrEmpty(titleInput ? titleInput.value : '');
        if (titleValue !== textOrEmpty(expected.title)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('form.title'),
                expected: orNone(expected.title),
                actual: orNone(titleValue)
            }), titleInput);
            return;
        }
        var pointsValue = textOrEmpty(pointsInput ? pointsInput.value : '');
        if (Number(pointsValue) !== Number(expected.points)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('form.story_points'),
                expected: String(expected.points),
                actual: orNone(pointsValue)
            }), pointsInput);
            return;
        }
        var statusValue = statusInput ? statusInput.value : '';
        if (statusValue !== expected.status) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('form.initial_status'),
                expected: ticketStatusLabel(expected.status),
                actual: ticketStatusLabel(statusValue)
            }), statusInput);
            return;
        }
        var assigneeRaw = assigneeInput ? assigneeInput.value : '';
        var assigneeValue = assigneeRaw === '' ? null : Number(assigneeRaw);
        if (!sameIdValue(assigneeValue, expected.assignee_id)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('form.assignee'),
                expected: memberNameById(expected.assignee_id),
                actual: memberNameById(assigneeValue)
            }), assigneeInput);
            return;
        }
        var criteriaValue = textOrEmpty(criteriaInput ? criteriaInput.value : '');
        if (criteriaValue !== textOrEmpty(expected.criteria)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('form.acceptance_criteria'),
                expected: orNone(expected.criteria),
                actual: orNone(criteriaValue)
            }), criteriaInput);
        }
    }

    function validateTicketRowTraining(event, current, form) {
        var ticketId = Number(form.getAttribute('data-ticket-id'));
        var expected = current.expected;
        if (ticketId !== Number(expected.ticketId)) {
            stopTrainingEvent(event, tr('training.error_choose_ticket', { code: expected.ticketCode }), byId(current.targetId));
            return;
        }
        if (current.kind === 'update_ticket_status') {
            var statusSelect = form.querySelector('select[name="status"]');
            var statusValue = statusSelect ? statusSelect.value : '';
            if (statusValue !== expected.status) {
                stopTrainingEvent(event, tr('training.error_field', {
                    field: tr('training.field_status'),
                    expected: ticketStatusLabel(expected.status),
                    actual: ticketStatusLabel(statusValue)
                }), statusSelect);
            }
            return;
        }
        var assigneeSelect = form.querySelector('select[name="assignee_id"]');
        var assigneeRaw = assigneeSelect ? assigneeSelect.value : '';
        var assigneeValue = assigneeRaw === '' ? null : Number(assigneeRaw);
        if (!sameIdValue(assigneeValue, expected.assignee_id)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('form.assignee'),
                expected: memberNameById(expected.assignee_id),
                actual: memberNameById(assigneeValue)
            }), assigneeSelect);
        }
    }

    function validateStandupTraining(event, current, form) {
        var expected = current.expected;
        var yesterdayInput = form.querySelector('#yesterdayText');
        var todayInput = form.querySelector('#todayText');
        var blockerInput = form.querySelector('#blockerText');
        var blockedInput = form.querySelector('#blockedTicket');

        var yesterdayValue = textOrEmpty(yesterdayInput ? yesterdayInput.value : '');
        if (yesterdayValue !== textOrEmpty(expected.yesterday_text)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('standup.yesterday'),
                expected: orNone(expected.yesterday_text),
                actual: orNone(yesterdayValue)
            }), yesterdayInput);
            return;
        }
        var todayValue = textOrEmpty(todayInput ? todayInput.value : '');
        if (todayValue !== textOrEmpty(expected.today_text)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('standup.today'),
                expected: orNone(expected.today_text),
                actual: orNone(todayValue)
            }), todayInput);
            return;
        }
        var blockerValue = textOrEmpty(blockerInput ? blockerInput.value : '');
        if (blockerValue !== textOrEmpty(expected.blocker_text)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('standup.blockers'),
                expected: orNone(expected.blocker_text),
                actual: orNone(blockerValue)
            }), blockerInput);
            return;
        }
        var blockedRaw = blockedInput ? blockedInput.value : '';
        var blockedValue = blockedRaw === '' ? null : Number(blockedRaw);
        if (!sameIdValue(blockedValue, expected.blocked_ticket_id)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('standup.blocked_ticket'),
                expected: ticketLabelById(expected.blocked_ticket_id),
                actual: ticketLabelById(blockedValue)
            }), blockedInput);
        }
    }

    function validateCommitTraining(event, current, form) {
        var expected = current.expected;
        var branchInput = form.querySelector('#commitBranch');
        var ticketSelect = form.querySelector('#commitTicket');
        var messageInput = form.querySelector('#commitMessage');

        var branchValue = textOrEmpty(branchInput ? branchInput.value : '');
        if (branchValue !== textOrEmpty(expected.branch_name)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('commits.branch'),
                expected: orNone(expected.branch_name),
                actual: orNone(branchValue)
            }), branchInput);
            return;
        }
        var ticketRaw = ticketSelect ? ticketSelect.value : '';
        var ticketValue = ticketRaw === '' ? null : Number(ticketRaw);
        if (!sameIdValue(ticketValue, expected.ticket_id)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('commits.related_ticket'),
                expected: ticketLabelById(expected.ticket_id),
                actual: ticketLabelById(ticketValue)
            }), ticketSelect);
            return;
        }
        var messageValue = textOrEmpty(messageInput ? messageInput.value : '');
        if (messageValue !== textOrEmpty(expected.message)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('commits.message'),
                expected: orNone(expected.message),
                actual: orNone(messageValue)
            }), messageInput);
        }
    }

    function validatePrTraining(event, current, form) {
        var expected = current.expected;
        var ticketSelect = form.querySelector('#prTicket');
        var sourceInput = form.querySelector('#prSource');
        var targetInput = form.querySelector('#prTarget');
        var summaryInput = form.querySelector('#prSummary');
        var notesInput = form.querySelector('#prTestNotes');

        var ticketRaw = ticketSelect ? ticketSelect.value : '';
        var ticketValue = ticketRaw === '' ? null : Number(ticketRaw);
        if (!sameIdValue(ticketValue, expected.ticket_id)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('commits.pr_ticket'),
                expected: ticketLabelById(expected.ticket_id),
                actual: ticketLabelById(ticketValue)
            }), ticketSelect);
            return;
        }
        var sourceValue = textOrEmpty(sourceInput ? sourceInput.value : '');
        if (sourceValue !== textOrEmpty(expected.source_branch)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('commits.source'),
                expected: orNone(expected.source_branch),
                actual: orNone(sourceValue)
            }), sourceInput);
            return;
        }
        var targetValue = textOrEmpty(targetInput ? targetInput.value : '');
        if (targetValue !== textOrEmpty(expected.target_branch)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('commits.target'),
                expected: orNone(expected.target_branch),
                actual: orNone(targetValue)
            }), targetInput);
            return;
        }
        var summaryValue = textOrEmpty(summaryInput ? summaryInput.value : '');
        if (summaryValue !== textOrEmpty(expected.summary)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('commits.summary'),
                expected: orNone(expected.summary),
                actual: orNone(summaryValue)
            }), summaryInput);
            return;
        }
        var notesValue = textOrEmpty(notesInput ? notesInput.value : '');
        if (notesValue !== textOrEmpty(expected.test_notes)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('commits.test_notes'),
                expected: orNone(expected.test_notes),
                actual: orNone(notesValue)
            }), notesInput);
        }
    }

    function validatePrUpdateTraining(event, current, form) {
        var expected = current.expected;
        var prId = Number(form.getAttribute('data-pr-id'));
        if (prId !== Number(expected.prId)) {
            stopTrainingEvent(event, tr('training.error_pr', {
                id: expected.prId,
                status: prStatusLabel(expected.status)
            }), byId(current.targetId));
            return;
        }
        var statusSelect = form.querySelector('select[name="status"]');
        var statusValue = statusSelect ? statusSelect.value : '';
        if (statusValue !== expected.status) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('training.field_pr_status'),
                expected: prStatusLabel(expected.status),
                actual: prStatusLabel(statusValue)
            }), statusSelect);
        }
    }

    function validateChatTraining(event, current, form) {
        var expected = current.expected;
        var channelSelect = byId('chatChannel');
        var channelValue = channelSelect ? channelSelect.value : '';
        if (channelValue !== expected.channel) {
            stopTrainingEvent(event, tr('training.error_channel', {
                channel: channelText(expected.channel)
            }), channelSelect);
            return;
        }
        var bodyInput = form.querySelector('#chatBody');
        var bodyValue = textOrEmpty(bodyInput ? bodyInput.value : '');
        if (bodyValue !== textOrEmpty(expected.body)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('training.field_message_body'),
                expected: orNone(expected.body),
                actual: orNone(bodyValue)
            }), bodyInput);
        }
    }

    function validateMemberTraining(event, current, form) {
        var expected = current.expected;
        var userId = Number(form.getAttribute('data-user-id'));
        if (userId !== Number(expected.userId)) {
            stopTrainingEvent(event, tr('training.error_member', { name: expected.name }), byId(current.targetId));
            return;
        }
        var modeSelect = form.querySelector('select[name="mode"]');
        var modeValue = modeSelect ? modeSelect.value : '';
        if (modeValue !== expected.mode) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('training.field_mode'),
                expected: modeShortText(expected.mode),
                actual: modeShortText(modeValue)
            }), modeSelect);
            return;
        }
        var lockInput = form.querySelector('input[name="lock"]');
        var lockValue = Boolean(lockInput && lockInput.checked);
        if (lockValue !== Boolean(expected.lock)) {
            stopTrainingEvent(event, tr('training.error_field', {
                field: tr('training.field_lock'),
                expected: lockText(Boolean(expected.lock)),
                actual: lockText(lockValue)
            }), lockInput);
        }
    }

    function handleTrainingSubmitCapture(event) {
        var current = activeTrainingCase();
        if (!current) return;
        var form = event.target;
        if (!form || form.tagName !== 'FORM') return;

        if (form.id === 'ticketForm') {
            if (current.kind !== 'create_ticket') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            validateCreateTicketTraining(event, current, form);
            return;
        }
        if (form.classList.contains('ticket-form')) {
            if (current.kind !== 'update_ticket_status' && current.kind !== 'assign_ticket') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            validateTicketRowTraining(event, current, form);
            return;
        }
        if (form.id === 'standupForm') {
            if (current.kind !== 'standup') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            validateStandupTraining(event, current, form);
            return;
        }
        if (form.id === 'commitForm') {
            if (current.kind !== 'create_commit') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            validateCommitTraining(event, current, form);
            return;
        }
        if (form.id === 'prForm') {
            if (current.kind !== 'create_pr') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            validatePrTraining(event, current, form);
            return;
        }
        if (form.classList.contains('pr-status-form')) {
            if (current.kind !== 'update_pr') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            validatePrUpdateTraining(event, current, form);
            return;
        }
        if (form.id === 'chatForm') {
            if (current.kind !== 'send_message') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            validateChatTraining(event, current, form);
            return;
        }
        if (form.classList.contains('member-form')) {
            if (current.kind !== 'member_mode') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            validateMemberTraining(event, current, form);
        }
    }

    function handleTrainingClickCapture(event) {
        var current = activeTrainingCase();
        if (!current) return;
        var target = event.target;
        if (!target || !target.closest) return;

        var modeButton = target.closest('#modeControls .mode-btn');
        if (modeButton) {
            if (current.kind !== 'own_mode') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            var modeValue = modeButton.getAttribute('data-mode') || '';
            if (modeValue !== current.expected.mode) {
                var correctButton = document.querySelector(
                    '#modeControls .mode-btn[data-mode="' + current.expected.mode + '"]'
                );
                stopTrainingEvent(event, tr('training.error_mode', {
                    mode: modeText(current.expected.mode)
                }), correctButton || modeButton);
            }
            return;
        }

        var syncButton = target.closest('button[data-action="sync-commit"]');
        if (syncButton) {
            if (current.kind !== 'sync_commit') {
                stopTrainingEvent(event, tr('training.error_wrong_action'), null);
                return;
            }
            var commitId = Number(syncButton.getAttribute('data-commit-id'));
            if (commitId !== Number(current.expected.commitId)) {
                stopTrainingEvent(event, tr('training.error_sync', {
                    branch: current.expected.branch_name
                }), byId(current.targetId) || syncButton);
            }
            return;
        }

        var closeButton = target.closest('#closeDayButton');
        if (closeButton && current.kind !== 'close_day') {
            stopTrainingEvent(event, tr('training.error_wrong_action'), null);
        }
    }

    /* ---------- Acciones ---------- */

    async function reloadData() {
        var data = await window.Api.bootstrap();
        state.data = data;
        renderData();
        verifyTrainingOutcome();
    }

    function setTicketPanel(open, moveFocus) {
        var panel = byId('newTicketPanel');
        var toggle = byId('toggleTicketForm');
        if (!panel || !toggle) return;
        panel.hidden = !open;
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
            if (moveFocus) {
                var title = byId('ticketTitle');
                if (title) title.focus();
            }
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
        var wasTrainingPending = Boolean(activeTrainingCase());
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
            if (wasTrainingPending && state.training.open && state.training.solved) {
                var trainingNextButton = byId('trainingNext');
                if (trainingNextButton) focusTrainingNode(trainingNextButton);
            } else {
                var toggle = byId('toggleTicketForm');
                if (toggle) toggle.focus();
            }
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
        var wasTrainingPending = Boolean(activeTrainingCase());
        await runAction(button, async function () {
            var response = await window.Api.sendMessage(state.channel, body);
            if (textarea) textarea.value = '';
            state.training.sentKey = state.channel + '|' + body;
            showStatus(response.message || tr('app.message_sent_fallback'));
            await loadMessages();
            if (wasTrainingPending && state.training.open && state.training.solved) {
                var trainingNextButton = byId('trainingNext');
                if (trainingNextButton) focusTrainingNode(trainingNextButton);
            } else if (textarea) {
                textarea.focus();
            }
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

    /* ---------- Reinicio de la base de datos (docente) ---------- */

    function updateCsrfToken(token) {
        if (typeof token !== 'string' || token === '') return;
        var meta = document.querySelector('meta[name="csrf-token"]');
        if (meta) meta.setAttribute('content', token);
    }

    function setAppInert(inert) {
        var regions = document.querySelectorAll('.app-header, .app-nav, .app-main, .app-footer, .guide');
        Array.prototype.forEach.call(regions, function (region) {
            if (inert) {
                region.setAttribute('inert', '');
                region.setAttribute('aria-hidden', 'true');
            } else {
                region.removeAttribute('inert');
                region.removeAttribute('aria-hidden');
            }
        });
    }

    function showResetError(message) {
        var error = byId('resetError');
        if (!error) return;
        error.textContent = message || '';
        error.hidden = !message;
    }

    function syncResetControls() {
        var busy = state.reset.busy;
        var check = byId('resetConfirmCheck');
        var confirm = byId('resetConfirmButton');
        var cancel = byId('resetCancel');
        var close = byId('resetDialogClose');
        if (confirm) confirm.disabled = busy || !(check && check.checked);
        if (check) check.disabled = busy;
        if (cancel) cancel.disabled = busy;
        if (close) close.disabled = busy;
        if (confirm) {
            if (busy) confirm.setAttribute('aria-busy', 'true');
            else confirm.removeAttribute('aria-busy');
        }
    }

    function openResetDialog() {
        var dialog = byId('resetDialog');
        if (!dialog || state.reset.open) return;
        if (state.training.open) closeTraining(false);
        if (state.training.offerOpen) closeTrainingOffer(false);
        if (state.guideOpen) closeGuide(false);
        var trigger = byId('resetDatabaseButton');
        if (!trigger) trigger = document.activeElement;
        state.reset.trigger = (trigger && trigger !== document.body && typeof trigger.focus === 'function') ? trigger : null;
        state.reset.open = true;
        state.reset.busy = false;
        var check = byId('resetConfirmCheck');
        if (check) check.checked = false;
        showResetError('');
        syncResetControls();
        dialog.hidden = false;
        setAppInert(true);
        document.body.classList.add('modal-open');
        var title = byId('resetDialogTitle');
        if (title) {
            try { title.focus({ preventScroll: true }); } catch (error) { title.focus(); }
        }
    }

    function closeResetDialog(returnFocus) {
        if (!state.reset.open || state.reset.busy) return;
        state.reset.open = false;
        showResetError('');
        var check = byId('resetConfirmCheck');
        if (check) check.checked = false;
        syncResetControls();
        var dialog = byId('resetDialog');
        if (dialog) dialog.hidden = true;
        setAppInert(false);
        document.body.classList.remove('modal-open');
        if (returnFocus) {
            var target = state.reset.trigger;
            if (!target || !target.isConnected) target = byId('resetDatabaseButton');
            if (target && typeof target.focus === 'function') {
                try { target.focus({ preventScroll: false }); } catch (error) { target.focus(); }
            }
        }
        state.reset.trigger = null;
    }

    function trapResetFocus(event) {
        var panel = byId('resetDialogPanel');
        if (!panel) return;
        var nodes = panel.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])');
        var focusable = [];
        Array.prototype.forEach.call(nodes, function (node) {
            if (!node.disabled && node.offsetParent !== null) focusable.push(node);
        });
        if (!focusable.length) {
            event.preventDefault();
            return;
        }
        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        var active = document.activeElement;
        if (event.shiftKey) {
            if (active === first || active === byId('resetDialogTitle') || !panel.contains(active)) {
                event.preventDefault();
                try { last.focus(); } catch (error) { last.focus(); }
            }
        } else if (active === last || !panel.contains(active)) {
            event.preventDefault();
            try { first.focus(); } catch (error) { first.focus(); }
        }
    }

    async function handleResetSubmit(event) {
        event.preventDefault();
        if (state.reset.busy) return;
        var check = byId('resetConfirmCheck');
        if (!check || !check.checked) {
            showResetError(tr('reset.confirm_required'));
            if (check) check.focus();
            return;
        }
        if (!state.reset.open) return;

        state.reset.busy = true;
        showResetError('');
        syncResetControls();

        try {
            var response = await window.Api.resetDatabase(true);
            updateCsrfToken(response && response.csrf_token);
            var backupName = response && response.backup && response.backup.name ? String(response.backup.name) : '';
            var successMessage = backupName !== ''
                ? tr('reset.success', { file: backupName })
                : (response && response.message ? response.message : tr('reset.error'));
            state.reset.busy = false;
            closeResetDialog(true);
            try {
                await reloadData();
            } catch (reloadError) {
                if (reloadError && reloadError.name === 'ApiError' && reloadError.status === 401) {
                    window.location.assign('login.php');
                    return;
                }
                handleError(reloadError);
                return;
            }
            showStatus(successMessage);
        } catch (error) {
            state.reset.busy = false;
            if (error && error.name === 'ApiError' && error.status === 401) {
                closeResetDialog(false);
                handleError(error);
                return;
            }
            syncResetControls();
            var message = (error && typeof error.message === 'string' && error.message !== '')
                ? error.message
                : tr('reset.error');
            showResetError(message);
            var errorBox = byId('resetError');
            if (errorBox) {
                try { errorBox.focus({ preventScroll: true }); } catch (focusError) { errorBox.focus(); }
            }
        }
    }

    /* ---------- Acciones de administracion ---------- */

    var adminDeleteTimer = null;
    var adminDeleteArmedId = null;

    function resetAdminDeleteButton(button) {
        if (!button) return;
        button.removeAttribute('data-armed');
        button.textContent = tr('admin.delete_user');
        button.classList.remove('btn-danger');
        button.classList.add('btn-danger-outline');
    }

    function armAdminDelete(button) {
        var id = Number(button.getAttribute('data-user-id'));
        if (!id) return;
        if (adminDeleteArmedId === id && button.getAttribute('data-armed') === 'true') {
            adminDeleteArmedId = null;
            window.clearTimeout(adminDeleteTimer);
            resetAdminDeleteButton(button);
            runAction(button, async function () {
                var response = await window.Api.adminDeleteUser(id);
                showStatus(response.message || tr('api.admin_user_deleted'));
                await reloadData();
            });
            return;
        }
        document.querySelectorAll('.admin-delete-user').forEach(resetAdminDeleteButton);
        adminDeleteArmedId = id;
        button.setAttribute('data-armed', 'true');
        button.textContent = tr('admin.delete_confirm');
        button.classList.remove('btn-danger-outline');
        button.classList.add('btn-danger');
        window.clearTimeout(adminDeleteTimer);
        adminDeleteTimer = window.setTimeout(function () {
            adminDeleteArmedId = null;
            resetAdminDeleteButton(button);
        }, 6000);
    }

    async function handleAdminCreateUser(event) {
        event.preventDefault();
        var form = event.currentTarget;
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        var button = form.querySelector('button[type="submit"]');
        await runAction(button, async function () {
            var fd = new FormData(form);
            var superInput = form.querySelector('input[name="is_superadmin"]');
            var response = await window.Api.adminCreateUser({
                name: String(fd.get('name') || '').trim(),
                email: String(fd.get('email') || '').trim(),
                password: String(fd.get('password') || ''),
                password_confirm: String(fd.get('password_confirm') || ''),
                sprint_role: String(fd.get('sprint_role') || ''),
                learning_mode: String(fd.get('learning_mode') || 'guided'),
                is_superadmin: Boolean(superInput && superInput.checked)
            });
            form.reset();
            var roleSelect = byId('adminCreateRole');
            if (roleSelect) roleSelect.value = 'frontend';
            showStatus(response.message || tr('api.admin_user_created'));
            await reloadData();
        });
    }

    async function handleAdminUpdateUser(event, form) {
        event.preventDefault();
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        var userId = Number(form.getAttribute('data-user-id'));
        if (!userId) return;
        var button = form.querySelector('button[type="submit"]');
        await runAction(button, async function () {
            var fd = new FormData(form);
            var roleSelect = form.querySelector('select[name="sprint_role"]');
            var modeSelect = form.querySelector('select[name="learning_mode"]');
            var superInput = form.querySelector('input[name="is_superadmin"]');
            var response = await window.Api.adminUpdateUser({
                id: userId,
                name: String(fd.get('name') || '').trim(),
                sprint_role: roleSelect ? roleSelect.value : '',
                learning_mode: modeSelect ? modeSelect.value : 'guided',
                is_superadmin: Boolean(superInput && superInput.checked),
                new_password: String(fd.get('new_password') || ''),
                new_password_confirm: String(fd.get('new_password_confirm') || '')
            });
            showStatus(response.message || tr('api.admin_user_updated'));
            await reloadData();
        });
    }

    async function handleAdminCreateSprint(event) {
        event.preventDefault();
        var form = event.currentTarget;
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        var button = form.querySelector('button[type="submit"]');
        await runAction(button, async function () {
            var fd = new FormData(form);
            var response = await window.Api.adminCreateSprint({
                sprint_name: String(fd.get('sprint_name') || '').trim(),
                sprint_goal: String(fd.get('sprint_goal') || '').trim() || null,
                starts_on: String(fd.get('starts_on') || ''),
                ends_on: String(fd.get('ends_on') || ''),
                sprint_status: String(fd.get('sprint_status') || 'planned')
            });
            form.reset();
            showStatus(response.message || tr('api.admin_sprint_created'));
            await reloadData();
        });
    }

    async function handleAdminActivateSprint(button) {
        var id = Number(button.getAttribute('data-sprint-id'));
        if (!id) return;
        await runAction(button, async function () {
            var response = await window.Api.adminActivateSprint(id);
            showStatus(response.message || tr('api.admin_sprint_activated'));
            await reloadData();
        });
    }

    /* ---------- Eventos ---------- */

    function bindEvents() {
        var logoutButton = byId('logoutButton');
        if (logoutButton) logoutButton.addEventListener('click', handleLogout);

        var resetDatabaseButton = byId('resetDatabaseButton');
        if (resetDatabaseButton) {
            resetDatabaseButton.addEventListener('click', function () {
                openResetDialog();
            });
        }
        var resetDialog = byId('resetDialog');
        if (resetDialog) {
            resetDialog.addEventListener('click', function (event) {
                if (event.target === resetDialog) closeResetDialog(true);
            });
        }
        var resetDialogClose = byId('resetDialogClose');
        if (resetDialogClose) {
            resetDialogClose.addEventListener('click', function () {
                closeResetDialog(true);
            });
        }
        var resetCancel = byId('resetCancel');
        if (resetCancel) {
            resetCancel.addEventListener('click', function () {
                closeResetDialog(true);
            });
        }
        var resetConfirmCheck = byId('resetConfirmCheck');
        if (resetConfirmCheck) {
            resetConfirmCheck.addEventListener('change', function () {
                showResetError('');
                syncResetControls();
            });
        }
        var resetForm = byId('resetForm');
        if (resetForm) resetForm.addEventListener('submit', handleResetSubmit);

        var guideButton = byId('guideButton');
        if (guideButton) {
            guideButton.addEventListener('click', function () {
                openGuide(true);
            });
        }
        var guideReactivate = byId('guideReactivate');
        if (guideReactivate) {
            guideReactivate.addEventListener('click', function () {
                handleReactivateGuide();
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

        var trainingButton = byId('trainingButton');
        if (trainingButton) {
            trainingButton.addEventListener('click', function () {
                openTraining(null, true);
            });
        }
        var trainingClose = byId('trainingClose');
        if (trainingClose) {
            trainingClose.addEventListener('click', function () {
                closeTraining(true);
            });
        }
        var trainingNext = byId('trainingNext');
        if (trainingNext) {
            trainingNext.addEventListener('click', function () {
                trainingGo(1, false);
            });
        }
        var trainingSkip = byId('trainingSkip');
        if (trainingSkip) {
            trainingSkip.addEventListener('click', function () {
                trainingGo(1, true);
            });
        }
        var trainingRestart = byId('trainingRestart');
        if (trainingRestart) {
            trainingRestart.addEventListener('click', function () {
                restartTraining();
            });
        }
        var offerStart = byId('trainingOfferStart');
        if (offerStart) {
            offerStart.addEventListener('click', function () {
                openTraining('case-001', true);
            });
        }
        var offerDismiss = byId('trainingOfferDismiss');
        if (offerDismiss) {
            offerDismiss.addEventListener('click', function () {
                closeTrainingOffer(true);
            });
        }
        var offerClose = byId('trainingOfferClose');
        if (offerClose) {
            offerClose.addEventListener('click', function () {
                closeTrainingOffer(true);
            });
        }

        document.addEventListener('keydown', function (event) {
            if (state.reset.open) {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    if (!state.reset.busy) closeResetDialog(true);
                    return;
                }
                if (event.key === 'Tab') {
                    trapResetFocus(event);
                    return;
                }
            }
            if (event.key !== 'Escape') return;
            if (state.training.open) {
                var trainingCard = byId('trainingCard');
                var trainingInside = Boolean(trainingCard && trainingCard.contains(document.activeElement));
                closeTraining(trainingInside);
                event.preventDefault();
                return;
            }
            if (state.training.offerOpen) {
                var offerCard = byId('trainingOffer');
                var offerInside = Boolean(offerCard && offerCard.contains(document.activeElement));
                closeTrainingOffer(offerInside);
                event.preventDefault();
                return;
            }
            if (state.guideOpen) {
                var card = byId('guideCard');
                var inside = Boolean(card && card.contains(document.activeElement));
                closeGuide(inside);
                event.preventDefault();
            }
        });

        document.addEventListener('submit', handleTrainingSubmitCapture, true);
        document.addEventListener('click', handleTrainingClickCapture, true);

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

        var adminCreateUserForm = byId('adminCreateUserForm');
        if (adminCreateUserForm) adminCreateUserForm.addEventListener('submit', handleAdminCreateUser);

        var adminCreateSprintForm = byId('adminCreateSprintForm');
        if (adminCreateSprintForm) adminCreateSprintForm.addEventListener('submit', handleAdminCreateSprint);

        var adminUsersRoot = byId('adminUsers');
        if (adminUsersRoot) {
            adminUsersRoot.addEventListener('submit', function (event) {
                var target = event.target;
                if (target && target.classList && target.classList.contains('admin-user-form')) {
                    handleAdminUpdateUser(event, target);
                }
            });
            adminUsersRoot.addEventListener('click', function (event) {
                var target = event.target;
                var button = target && target.closest ? target.closest('.admin-delete-user') : null;
                if (button && adminUsersRoot.contains(button)) {
                    event.preventDefault();
                    armAdminDelete(button);
                }
            });
        }

        var adminSprintsRoot = byId('adminSprints');
        if (adminSprintsRoot) {
            adminSprintsRoot.addEventListener('click', function (event) {
                var target = event.target;
                var button = target && target.closest ? target.closest('.admin-activate-sprint') : null;
                if (button && adminSprintsRoot.contains(button)) {
                    handleAdminActivateSprint(button);
                }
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
            if (state.view === 'admin' && Number(state.data.user.is_superadmin) !== 1) {
                activateView('resumen', false);
            }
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
