# Woordje · 荷兰语练习

自己添加荷兰语单词和句子，用翻译、组句、背诵三种方式练习。可以安装到手机主屏幕，离线可用，手机和电脑自动同步。

只在一台电脑上用：双击 `index.html` 即可，不需要下面的设置。

## 设置同步

### 1. Supabase（登录和数据）

1. 在 [supabase.com](https://supabase.com) 注册并新建一个项目。
2. 打开 **SQL Editor**，粘贴 `supabase/setup.sql` 的全部内容，点 Run。
3. 打开 **Authentication → Users → Add user → Create new user**，填自己的邮箱和一个强密码，勾选 **Auto Confirm User**。
4. 在 **Authentication** 的登录设置（Sign In / Providers）里关闭 **Allow new users to sign up**，这样别人不能注册。
5. 在项目设置里找到 **Project URL** 和 **Publishable key**（或旧版的 anon key），填进 `config.js`。
   这两项可以公开。**secret / service_role key 不能填，也不要发给任何人。**

### 2. GitHub Pages（网址）

1. 在 GitHub 新建一个仓库（免费账号需要选 Public），把这个文件夹里的所有文件上传上去，包括 `icons` 和 `supabase` 文件夹。
2. 打开仓库的 **Settings → Pages**，Source 选 **Deploy from a branch**，分支选 `main`，文件夹选 `/ (root)`，保存。
3. 等一两分钟，页面上会显示网址，形如 `https://<用户名>.github.io/<仓库名>/`。

### 3. 电脑

1. 如果之前在本地用过：打开原来的 `index.html`，点「导出备份」。
2. 打开新网址，登录，点「导入备份」。只在一台设备上导入一次，否则内容会重复。

### 4. iPhone

1. 用 Safari 打开网址，点「分享 → 添加到主屏幕」。
2. 从主屏幕图标打开，**在里面登录**（它和 Safari 的数据是分开的）。

## 文件

- `logic.js`：判题、学习进度、批量解析
- `store.js`：本地数据、逐条合并
- `sync.js`：登录和同步；`config.js`：同步设置
- `app.js`、`style.css`：页面
- `sw.js`、`manifest.webmanifest`：安装和离线使用
- 测试：`node --test`
