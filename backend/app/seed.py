import json
import random
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy.orm import Session

from .auth import hash_password
from .config import settings
from .models import (
    Attempt,
    AttemptAnswer,
    Chunk,
    Course,
    Document,
    Exam,
    Paper,
    PaperQuestion,
    Question,
    Tag,
    User,
)
from .rag.chunker import chunk_pages
from .rag.store import build_chunk_vector, invalidate_index
from .services.grading import grade_answer, update_attempt_totals

SEED_DIR = Path(__file__).resolve().parent / "seed_data"
TAG_COLORS = {
    "OSI模型": "geekblue",
    "TCP/IP": "blue",
    "传输层": "cyan",
    "网络层": "purple",
    "应用层": "green",
    "网络安全": "red",
    "局域网": "orange",
}


def seed_if_empty(db: Session) -> None:
    if db.query(User).count() > 0:
        return
    random.seed(42)

    teacher = User(
        username="teacher",
        password_hash=hash_password("123456"),
        name="王老师",
        role="teacher",
    )
    student1 = User(
        username="student",
        password_hash=hash_password("123456"),
        name="李小明",
        role="student",
    )
    student2 = User(
        username="student2",
        password_hash=hash_password("123456"),
        name="张小红",
        role="student",
    )
    student3 = User(
        username="student3",
        password_hash=hash_password("123456"),
        name="陈小刚",
        role="student",
    )
    db.add_all([teacher, student1, student2, student3])
    db.commit()

    course = Course(
        name="计算机网络基础",
        description="面向计算机类专业的基础课程，覆盖 OSI 模型、TCP/IP、局域网、网络层与网络安全。",
        created_by=teacher.id,
    )
    db.add(course)
    db.commit()

    tags = {}
    for name, color in TAG_COLORS.items():
        tag = Tag(course_id=course.id, name=name, color=color)
        db.add(tag)
        tags[name] = tag
    db.commit()

    document = _seed_document(db, course)
    questions = _seed_questions(db, course, tags, teacher, document)
    paper = _seed_paper(db, course, questions, teacher)
    exam = _seed_exam(db, course, paper, teacher)
    _seed_attempts(db, exam, paper, [student1, student2, student3])


def bootstrap_admin(db: Session) -> None:
    """按环境变量创建首个管理员账号，已存在则跳过（生产环境使用）。"""
    username = settings.admin_username
    password = settings.admin_password
    if not username or not password:
        return
    if len(password) < 6:
        return
    user = db.query(User).filter(User.username == username).first()
    if user:
        if user.role != "teacher":
            user.role = "teacher"
            db.commit()
        return
    db.add(
        User(
            username=username,
            password_hash=hash_password(password),
            name=settings.admin_name,
            role="teacher",
        )
    )
    db.commit()


def _seed_document(db: Session, course: Course) -> Document:
    content = (SEED_DIR / "computer_network.md").read_text(encoding="utf-8")
    chunks = chunk_pages([{"page": None, "text": content}])
    document = Document(
        course_id=course.id,
        title="计算机网络基础讲义",
        filename="计算机网络基础讲义.md",
        stored_name="",
        ext="md",
        size=len(content.encode("utf-8")),
        pages=1,
        chunk_count=len(chunks),
        status="ready",
    )
    db.add(document)
    db.flush()
    for seq, chunk in enumerate(chunks, start=1):
        db.add(
            Chunk(
                document_id=document.id,
                course_id=course.id,
                seq=seq,
                page=None,
                content=chunk["content"],
                vector=build_chunk_vector(chunk["content"]),
            )
        )
    db.commit()
    invalidate_index(course.id)
    return document


def _add_question(
    db: Session,
    course: Course,
    document: Document,
    teacher: User,
    tags: dict,
    qtype: str,
    stem: str,
    options: list,
    answer: list,
    explanation: str,
    difficulty: int,
    tag_names: list,
    keyword: str,
) -> Question:
    chunk = None
    if keyword:
        chunk = (
            db.query(Chunk)
            .filter(Chunk.document_id == document.id, Chunk.content.contains(keyword))
            .first()
        )
    source_ids = [chunk.id] if chunk else []
    source_note = document.title
    if chunk:
        source_note = f"{document.title}（片段 {chunk.seq}）"
    question = Question(
        course_id=course.id,
        type=qtype,
        stem=stem,
        options=json.dumps(options, ensure_ascii=False),
        answer=json.dumps(answer, ensure_ascii=False),
        explanation=explanation,
        difficulty=difficulty,
        source_chunk_ids=json.dumps(source_ids),
        source_note=source_note,
        ai_generated=False,
        created_by=teacher.id,
    )
    question.tags = [tags[name] for name in tag_names if name in tags]
    db.add(question)
    db.flush()
    return question


def _seed_questions(db: Session, course: Course, tags: dict, teacher: User, document: Document) -> dict:
    items = [
        dict(
            code="S1",
            qtype="single",
            stem="在 OSI 参考模型中，负责端到端可靠数据传输的是哪一层？",
            options=["网络层", "传输层", "数据链路层", "会话层"],
            answer=["B"],
            explanation="传输层负责端到端的通信，TCP 在该层提供可靠传输；网络层负责分组转发与路由。",
            difficulty=2,
            tag_names=["传输层", "OSI模型"],
            keyword="传输层负责端到端的通信",
        ),
        dict(
            code="S2",
            qtype="single",
            stem="IPv4 地址的长度是多少位？",
            options=["16 位", "32 位", "64 位", "128 位"],
            answer=["B"],
            explanation="IPv4 地址长度为 32 位，通常采用点分十进制表示。",
            difficulty=1,
            tag_names=["网络层"],
            keyword="IPv4 地址长度为 32 位",
        ),
        dict(
            code="S3",
            qtype="single",
            stem="HTTP 协议默认使用的端口号是？",
            options=["21", "25", "53", "80"],
            answer=["D"],
            explanation="HTTP 默认端口为 80；HTTPS 默认端口为 443。",
            difficulty=1,
            tag_names=["应用层"],
            keyword="默认端口为 80",
        ),
        dict(
            code="S4",
            qtype="single",
            stem="DNS 的主要功能是？",
            options=["将域名解析为 IP 地址", "为主机分配 MAC 地址", "对数据包进行加密", "选择最佳路由"],
            answer=["A"],
            explanation="DNS 是域名系统，负责把便于记忆的域名解析为对应的 IP 地址。",
            difficulty=1,
            tag_names=["应用层"],
            keyword="DNS 是域名系统",
        ),
        dict(
            code="S5",
            qtype="single",
            stem="下列设备中，工作在数据链路层的是？",
            options=["路由器", "交换机", "中继器", "网关"],
            answer=["B"],
            explanation="交换机根据 MAC 地址表转发帧，工作在数据链路层；路由器工作在网络层。",
            difficulty=2,
            tag_names=["局域网"],
            keyword="交换机是工作在数据链路层",
        ),
        dict(
            code="S6",
            qtype="single",
            stem="下列 IP 地址中属于私有地址的是？",
            options=["8.8.8.8", "192.168.1.10", "114.114.114.114", "202.96.128.86"],
            answer=["B"],
            explanation="192.168.0.0/16 属于私有地址范围，不能在公网直接路由。",
            difficulty=2,
            tag_names=["网络层"],
            keyword="192.168.1.1 属于私有地址",
        ),
        dict(
            code="S7",
            qtype="single",
            stem="子网掩码为 255.255.255.0 的网段，可分配给主机的地址数量是？",
            options=["254 个", "255 个", "256 个", "512 个"],
            answer=["A"],
            explanation="/24 网段共 256 个地址，去掉网络地址和广播地址，可分配 254 个主机地址。",
            difficulty=3,
            tag_names=["网络层"],
            keyword="可分配给主机的地址数量为 254 个",
        ),
        dict(
            code="S8",
            qtype="single",
            stem="HTTPS 协议默认使用的端口号是？",
            options=["80", "443", "8080", "21"],
            answer=["B"],
            explanation="HTTPS 在 HTTP 基础上使用 TLS/SSL 加密，默认端口为 443。",
            difficulty=1,
            tag_names=["应用层", "网络安全"],
            keyword="默认端口为 443",
        ),
        dict(
            code="S9",
            qtype="single",
            stem="路由选择与分组转发主要发生在 OSI 模型的哪一层？",
            options=["物理层", "数据链路层", "网络层", "传输层"],
            answer=["C"],
            explanation="网络层负责路由选择与分组转发，典型协议是 IP 协议。",
            difficulty=2,
            tag_names=["网络层", "OSI模型"],
            keyword="网络层负责分组转发和路由选择",
        ),
        dict(
            code="S10",
            qtype="single",
            stem="与 TCP 相比，UDP 的主要特点是？",
            options=["面向连接且可靠", "必须先建立连接才能传输", "开销小、时延低", "提供自动重传机制"],
            answer=["C"],
            explanation="UDP 无连接、不保证可靠交付，但首部开销小、时延低，适合实时应用。",
            difficulty=2,
            tag_names=["传输层"],
            keyword="UDP 是无连接的传输层协议",
        ),
        dict(
            code="M1",
            qtype="multiple",
            stem="下列属于 TCP 协议特点的有？",
            options=["面向连接", "提供可靠传输", "支持全双工通信", "以数据报方式发送数据"],
            answer=["A", "B", "C"],
            explanation="TCP 面向连接、可靠、基于字节流并支持全双工；以数据报方式发送是 UDP 的特点。",
            difficulty=3,
            tag_names=["传输层"],
            keyword="TCP 是面向连接的",
        ),
        dict(
            code="M2",
            qtype="multiple",
            stem="下列协议中属于应用层协议的有？",
            options=["HTTP", "DNS", "SMTP", "IP"],
            answer=["A", "B", "C"],
            explanation="HTTP、DNS、SMTP 都是应用层协议，IP 属于网络层协议。",
            difficulty=2,
            tag_names=["应用层"],
            keyword="SMTP 用于发送电子邮件",
        ),
        dict(
            code="M3",
            qtype="multiple",
            stem="下列属于 IPv4 私有地址范围的有？",
            options=["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "224.0.0.0/4"],
            answer=["A", "B", "C"],
            explanation="常见私有地址范围包括 10.0.0.0/8、172.16.0.0/12、192.168.0.0/16；224.0.0.0/4 是组播地址。",
            difficulty=4,
            tag_names=["网络层"],
            keyword="常见的私有地址范围",
        ),
        dict(
            code="M4",
            qtype="multiple",
            stem="下列措施中有助于提升网络安全性的有？",
            options=["部署防火墙", "对敏感数据加密", "实施身份认证", "关闭所有安全日志"],
            answer=["A", "B", "C"],
            explanation="防火墙、加密和身份认证都能提升安全性；关闭日志会削弱审计和溯源能力。",
            difficulty=2,
            tag_names=["网络安全"],
            keyword="防火墙可以根据安全策略",
        ),
        dict(
            code="M5",
            qtype="multiple",
            stem="在交换机上划分 VLAN 的主要作用包括？",
            options=["隔离广播域", "提高网络安全性", "划分逻辑网络", "完全替代 IP 路由"],
            answer=["A", "B", "C"],
            explanation="VLAN 可以隔离广播域、划分逻辑网络并提升安全性，但不能替代路由实现不同网段互通。",
            difficulty=3,
            tag_names=["局域网"],
            keyword="划分 VLAN",
        ),
        dict(
            code="J1",
            qtype="judge",
            stem="UDP 提供面向连接的可靠数据传输服务。",
            options=["正确", "错误"],
            answer=["错误"],
            explanation="UDP 是无连接、不可靠的传输层协议；提供面向连接可靠传输的是 TCP。",
            difficulty=1,
            tag_names=["传输层"],
            keyword="UDP 是无连接的传输层协议",
        ),
        dict(
            code="J2",
            qtype="judge",
            stem="HTTPS 在 HTTP 的基础上使用 TLS/SSL 对通信内容进行加密。",
            options=["正确", "错误"],
            answer=["正确"],
            explanation="HTTPS 通过 TLS/SSL 提供加密、完整性校验和身份认证。",
            difficulty=1,
            tag_names=["网络安全", "应用层"],
            keyword="HTTPS 在 HTTP 的基础上",
        ),
        dict(
            code="J3",
            qtype="judge",
            stem="路由器可以连接不同网段，并隔离广播域。",
            options=["正确", "错误"],
            answer=["正确"],
            explanation="路由器工作在网络层，连接不同网段的同时可以隔离广播域。",
            difficulty=2,
            tag_names=["网络层"],
            keyword="路由器可以连接不同网段",
        ),
        dict(
            code="J4",
            qtype="judge",
            stem="IP 地址 192.168.1.1 可以直接在公网中被路由。",
            options=["正确", "错误"],
            answer=["错误"],
            explanation="192.168.1.1 属于私有地址，需要经过 NAT 转换后才能访问公网。",
            difficulty=1,
            tag_names=["网络层"],
            keyword="192.168.1.1 属于私有地址",
        ),
        dict(
            code="J5",
            qtype="judge",
            stem="CSMA/CD 是以太网中用于解决共享介质冲突的介质访问控制方法。",
            options=["正确", "错误"],
            answer=["正确"],
            explanation="CSMA/CD 通过载波监听和冲突检测解决以太网共享介质的发送冲突。",
            difficulty=2,
            tag_names=["局域网"],
            keyword="CSMA/CD",
        ),
        dict(
            code="F1",
            qtype="fill",
            stem="OSI 参考模型中，自下而上的第三层是________。",
            options=[],
            answer=["网络层"],
            explanation="OSI 七层自下而上为物理层、数据链路层、网络层、传输层、会话层、表示层、应用层。",
            difficulty=1,
            tag_names=["OSI模型"],
            keyword="OSI 参考模型将网络通信功能划分",
        ),
        dict(
            code="F2",
            qtype="fill",
            stem="将域名解析为 IP 地址的协议是________。",
            options=[],
            answer=["DNS"],
            explanation="DNS（域名系统）负责域名与 IP 地址之间的解析。",
            difficulty=1,
            tag_names=["应用层"],
            keyword="DNS 是域名系统",
        ),
        dict(
            code="F3",
            qtype="fill",
            stem="TCP 建立连接需要经过________次握手。",
            options=[],
            answer=["三|3|三次"],
            explanation="TCP 通过三次握手建立连接，确认双方收发能力并同步初始序列号。",
            difficulty=1,
            tag_names=["传输层"],
            keyword="三次握手",
        ),
        dict(
            code="SH1",
            qtype="short",
            stem="简述 TCP 三次握手的过程及主要目的。",
            options=[],
            answer=[
                "第一次握手：客户端发送 SYN 报文；第二次握手：服务器回复 SYN+ACK；第三次握手：客户端发送 ACK，连接建立。"
                "三次握手用于确认双方收发能力、同步初始序列号，并防止失效的连接请求报文造成资源浪费。"
            ],
            explanation="评分要点：三次报文方向与标志位、初始序列号同步、防止失效连接请求。",
            difficulty=4,
            tag_names=["传输层"],
            keyword="三次握手",
        ),
        dict(
            code="SH2",
            qtype="short",
            stem="简述 OSI 七层模型与 TCP/IP 四层模型的对应关系。",
            options=[],
            answer=[
                "OSI 分为物理层、数据链路层、网络层、传输层、会话层、表示层、应用层；TCP/IP 分为网络接口层、网际层、传输层、应用层。"
                "网络接口层对应物理层和数据链路层，网际层对应网络层，传输层对应传输层，应用层对应 OSI 的会话层、表示层和应用层。"
            ],
            explanation="评分要点：两个模型的层次名称及逐层对应关系，指出 TCP/IP 更精简。",
            difficulty=4,
            tag_names=["OSI模型", "TCP/IP"],
            keyword="TCP/IP 体系结构通常划分",
        ),
        dict(
            code="SH3",
            qtype="short",
            stem="简述对称加密与非对称加密的区别及适用场景。",
            options=[],
            answer=[
                "对称加密使用同一把密钥进行加解密，速度快，适合加密大量数据，但密钥分发管理困难；"
                "非对称加密使用公钥和私钥成对的密钥，公钥可公开、私钥保密，速度较慢，常用于密钥交换和数字签名。"
            ],
            explanation="评分要点：密钥数量与分发、性能差异、典型应用场景。",
            difficulty=4,
            tag_names=["网络安全"],
            keyword="对称加密使用同一把密钥",
        ),
        dict(
            code="SH4",
            qtype="short",
            stem="简述子网掩码的作用，并说明 255.255.255.0 的含义。",
            options=[],
            answer=[
                "子网掩码用于区分 IP 地址中的网络号和主机号。255.255.255.0 对应 /24，前 24 位为网络号，后 8 位为主机号，"
                "该网段共 256 个地址，去掉网络地址和广播地址后可分配 254 个主机地址。"
            ],
            explanation="评分要点：区分网络号/主机号，/24 前缀，网络地址、广播地址与可用主机数。",
            difficulty=3,
            tag_names=["网络层"],
            keyword="子网掩码 255.255.255.0",
        ),
        dict(
            code="SH5",
            qtype="short",
            stem="简述 DNS 域名解析的基本过程。",
            options=[],
            answer=[
                "主机先查询本地 DNS 缓存，若未命中则向本地域名服务器发起查询；本地域名服务器可代表主机进行递归查询，"
                "必要时依次向根域名服务器、顶级域名服务器和权威域名服务器进行迭代查询，最终把域名对应的 IP 地址返回给主机并缓存结果。"
            ],
            explanation="评分要点：本地缓存、本地域名服务器、递归/迭代查询、根与权威服务器、结果缓存。",
            difficulty=4,
            tag_names=["应用层"],
            keyword="DNS 是域名系统",
        ),
    ]

    created = {}
    for item in items:
        code = item.pop("code")
        created[code] = _add_question(db, course, document, teacher, tags, **item)
    db.commit()
    return created


def _seed_paper(db: Session, course: Course, questions: dict, teacher: User) -> Paper:
    spec = [
        ("single", ["S1", "S2", "S3", "S4", "S6", "S9"], 5),
        ("multiple", ["M1", "M2", "M5"], 8),
        ("judge", ["J1", "J2", "J4"], 4),
        ("fill", ["F1", "F3"], 5),
        ("short", ["SH1", "SH3"], 12),
    ]
    paper = Paper(
        course_id=course.id,
        title="计算机网络基础 · 阶段测验卷",
        description="覆盖 OSI 模型、TCP/IP、IP 地址与传输层核心知识点的综合测验。",
        duration_min=90,
        total_score=100,
        pass_score=60,
        status="ready",
        created_by=teacher.id,
    )
    db.add(paper)
    db.flush()
    seq = 1
    for _, codes, score in spec:
        for code in codes:
            db.add(
                PaperQuestion(
                    paper_id=paper.id,
                    question_id=questions[code].id,
                    score=score,
                    seq=seq,
                )
            )
            seq += 1
    db.commit()
    db.refresh(paper)
    return paper


def _seed_exam(db: Session, course: Course, paper: Paper, teacher: User) -> Exam:
    now = datetime.now()
    exam = Exam(
        paper_id=paper.id,
        course_id=course.id,
        title="计算机网络基础 · 阶段测验",
        description="随堂阶段测验，请在规定时间内完成。简答题由教师或 AI 辅助评阅。",
        start_at=now - timedelta(days=7),
        end_at=now + timedelta(days=45),
        duration_min=90,
        status="published",
        created_by=teacher.id,
    )
    db.add(exam)
    db.commit()
    db.refresh(exam)
    return exam


SHORT_ANSWERS = {
    "SH1": (
        "第一次握手客户端发送 SYN，第二次服务器回复 SYN+ACK，第三次客户端发送 ACK，连接建立。"
        "这样能确认双方收发能力并同步序列号，防止失效的连接请求占用服务器资源。"
    ),
    "SH3": (
        "对称加密加解密使用同一把密钥，速度快，适合加密大量数据，但密钥分发困难；"
        "非对称加密使用公钥和私钥，速度较慢，常用于密钥交换和数字签名。"
    ),
}


def _seed_attempts(db: Session, exam: Exam, paper: Paper, students: list) -> None:
    plan = [
        (students[0], 0.82, False, 6),
        (students[1], 0.55, False, 4),
        (students[2], 0.68, True, 2),
    ]
    paper_items = (
        db.query(PaperQuestion, Question)
        .join(Question, PaperQuestion.question_id == Question.id)
        .filter(PaperQuestion.paper_id == paper.id)
        .order_by(PaperQuestion.seq)
        .all()
    )

    for student, accuracy, leave_short_ungraded, days_ago in plan:
        started = datetime.now() - timedelta(days=days_ago, hours=1)
        submitted = started + timedelta(minutes=72)
        attempt = Attempt(
            exam_id=exam.id,
            student_id=student.id,
            status="submitted",
            started_at=started,
            submitted_at=submitted,
        )
        db.add(attempt)
        db.flush()
        question_types = {question.id: question.type for _, question in paper_items}

        for paper_item, question in paper_items:
            correct = json.loads(question.answer or "[]")
            if question.type == "single":
                if random.random() < accuracy:
                    value = correct[0]
                else:
                    letters = [chr(65 + i) for i in range(len(json.loads(question.options or "[]")))]
                    wrong = [letter for letter in letters if letter not in correct]
                    value = random.choice(wrong) if wrong else correct[0]
            elif question.type == "multiple":
                if random.random() < accuracy:
                    value = correct
                else:
                    value = correct[:-1] if len(correct) > 1 else correct
            elif question.type == "judge":
                if random.random() < accuracy:
                    value = correct[0]
                else:
                    value = "错误" if correct[0] == "正确" else "正确"
            elif question.type == "fill":
                if random.random() < accuracy:
                    value = correct[0].split("|")[0]
                else:
                    value = "不知道"
            else:
                value = _short_answer_for(question, accuracy)

            answer = AttemptAnswer(
                attempt_id=attempt.id,
                question=question,
                answer=json.dumps(value, ensure_ascii=False),
                max_score=paper_item.score,
            )
            if question.type == "short":
                if leave_short_ungraded:
                    answer.score = 0
                    answer.graded = False
                    answer.feedback = ""
                else:
                    result = grade_answer(question, value, paper_item.score, allow_ai=True)
                    answer.score = result["score"]
                    answer.graded = True
                    answer.feedback = result["feedback"]
            else:
                result = grade_answer(question, value, paper_item.score)
                answer.score = result["score"]
                answer.graded = True
                answer.feedback = result["feedback"]
            attempt.answers.append(answer)
            db.add(answer)

        update_attempt_totals(attempt, question_types)
        db.commit()


def _short_answer_for(question: Question, accuracy: float) -> str:
    content = ""
    if "三次握手" in question.stem:
        content = SHORT_ANSWERS["SH1"]
    elif "对称加密" in question.stem:
        content = SHORT_ANSWERS["SH3"]
    if not content:
        reference = json.loads(question.answer or "[]")
        content = reference[0] if reference else ""
    if accuracy < 0.6:
        return "只记得一部分要点，主要概念还不太清楚。"
    if accuracy < 0.75:
        return content[: max(20, len(content) // 2)]
    return content
