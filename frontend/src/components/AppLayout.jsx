import React, { useMemo, useState } from 'react'
import { Avatar, Button, Drawer, Dropdown, Grid, Layout, Menu, Select, Space, Tag } from 'antd'
import {
  BarChartOutlined,
  BookOutlined,
  CloudUploadOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  EditOutlined,
  FileTextOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  RobotOutlined,
  ScheduleOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useCourse } from '../context/CourseContext'

const { Header, Sider, Content } = Layout
const { useBreakpoint } = Grid

const TEACHER_MENU = [
  { key: '/', icon: <DashboardOutlined />, label: '工作台' },
  { key: '/knowledge', icon: <CloudUploadOutlined />, label: '知识库' },
  { key: '/generate', icon: <RobotOutlined />, label: 'AI 出题' },
  { key: '/questions', icon: <DatabaseOutlined />, label: '题库管理' },
  { key: '/papers', icon: <FileTextOutlined />, label: '智能组卷' },
  { key: '/exams', icon: <ScheduleOutlined />, label: '考试管理' },
  { key: '/stats', icon: <BarChartOutlined />, label: '统计分析' },
]

const STUDENT_MENU = [
  { key: '/', icon: <DashboardOutlined />, label: '学习工作台' },
  { key: '/student/exams', icon: <EditOutlined />, label: '我的考试' },
]

export default function AppLayout() {
  const { user, logout, isTeacher } = useAuth()
  const { courses, courseId, setCourseId } = useCourse()
  const navigate = useNavigate()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const screens = useBreakpoint()
  const isMobile = screens.lg === false

  const menuItems = isTeacher ? TEACHER_MENU : STUDENT_MENU
  const selectedKey = useMemo(() => {
    if (location.pathname === '/') return '/'
    const hit = menuItems
      .filter((item) => item.key !== '/')
      .find((item) => location.pathname.startsWith(item.key))
    return hit?.key || '/'
  }, [location.pathname, menuItems])

  const currentCourse = courses.find((item) => item.id === courseId)

  const go = (key) => {
    navigate(key)
    setMobileOpen(false)
  }

  const menuContent = (
    <>
      <div className="brand" onClick={() => go('/')}>
        <div className="brand-mark">智</div>
        <div className="brand-text">
          <div className="brand-title">智卷</div>
          <div className="brand-sub">RAG 智能题库</div>
        </div>
      </div>
      <div className="sider-section-label">{isTeacher ? '教学工作台' : '学生学习台'}</div>
      <Menu
        theme="dark"
        mode="inline"
        selectedKeys={[selectedKey]}
        items={menuItems}
        onClick={({ key }) => go(key)}
        className="app-menu"
      />
      <div className="sider-footer">
        <div className="sider-footer-title">RAG 可信出题</div>
        <div className="sider-footer-text">先检索课件原文，再生成试题，答案可溯源。</div>
      </div>
    </>
  )

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!isMobile && (
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          trigger={null}
          width={232}
          collapsedWidth={0}
          className="app-sider"
        >
          {menuContent}
        </Sider>
      )}
      {isMobile && (
        <Drawer
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          placement="left"
          width={264}
          closable={false}
          styles={{ body: { padding: 0, background: '#14122f' } }}
          className="mobile-nav-drawer"
        >
          {menuContent}
        </Drawer>
      )}
      <Layout>
        <Header className="app-header">
          <Space size={10}>
            <Button
              type="text"
              icon={isMobile || collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => (isMobile ? setMobileOpen(true) : setCollapsed(!collapsed))}
            />
            <div className="header-location">
              <BookOutlined />
              <span>{currentCourse?.name || '请选择课程'}</span>
            </div>
          </Space>
          <Space size={12} className="header-right">
            <Select
              value={courseId || undefined}
              onChange={setCourseId}
              className="course-select"
              style={{ width: 200 }}
              placeholder="选择课程"
              options={courses.map((item) => ({
                value: item.id,
                label: item.name,
              }))}
            />
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'role',
                    disabled: true,
                    label: (
                      <Tag color={isTeacher ? 'geekblue' : 'green'} style={{ marginRight: 0 }}>
                        {isTeacher ? '教师账号' : '学生账号'}
                      </Tag>
                    ),
                  },
                  { type: 'divider' },
                  {
                    key: 'logout',
                    icon: <LogoutOutlined />,
                    label: '退出登录',
                    onClick: () => {
                      logout()
                      navigate('/login')
                    },
                  },
                ],
              }}
              placement="bottomRight"
            >
              <Space className="user-chip" size={8}>
                <Avatar
                  size={isMobile ? 30 : 34}
                  style={{ background: 'linear-gradient(135deg,#4f46e5,#06b6d4)' }}
                >
                  {user?.name?.slice(0, 1) || <UserOutlined />}
                </Avatar>
                <div className="user-chip-text">
                  <div className="user-chip-name">{user?.name}</div>
                  <div className="user-chip-sub">{user?.username}</div>
                </div>
              </Space>
            </Dropdown>
          </Space>
        </Header>
        <Content className="app-content">
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  )
}
