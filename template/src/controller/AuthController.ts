import {
  AccessControl,
  Config,
  Controller,
  Delete,
  Get,
  isAuthenticated,
  Mail,
  NotFoundException,
  Patch,
  Post,
  rateLimiter,
  Route,
  SecurityConfig,
  ServiceUnavailableException,
  UnauthorizedException,
  ValidationException,
  Validator
} from "@lyra-js/core"
import bcrypt from "bcrypt"
import * as crypto from "node:crypto"

import { ResetPassword } from "@entity/ResetPassword"
import { User } from "@entity/User"
import { EmailTemplateService } from "@services/EmailTemplateService"

const securityConfig = new SecurityConfig().getConfig()

@Route({ path: "/auth" })
export class AuthController extends Controller {
  @Post({ path: "/sign-up" })
  async signUp() {
    try {
      const { username, firstname, lastname, email, password, passwordConfirm, acceptance } = this.req.body

      if (!username || !email || !password || !passwordConfirm) {
        return this.badRequest("Missing required fields")
      }

      if (!Validator.isUsernameValid(username)) {
        return this.badRequest("Invalid username")
      }

      if (!Validator.isEmailValid(email)) {
        return this.badRequest("Invalid email")
      }

      const isEmailUsed = await this.userRepository.findOneBy({ email })
      const isUsernameUsed = await this.userRepository.findOneBy({ username })

      if (isUsernameUsed) {
        return this.badRequest("Username already in use")
      }

      if (isEmailUsed) {
        return this.badRequest("Email already in use")
      }

      if (!Validator.isPasswordValid(password)) {
        return this.badRequest("Invalid password")
      }

      if (!acceptance) {
        return this.badRequest("Terms agreement is required")
      }

      const user = new User()
      const hashedPassword = await this.bcrypt.hash(password, 10)
      const validationSignature = crypto.randomBytes(32).toString("hex")

      user.username = username
      user.email = email
      user.password = hashedPassword
      user.role = "ROLE_USER"
      user.validation_signature = validationSignature
      user.signature_expires_at = new Date(Date.now() + 60 * 60 * 1000)
      if (firstname) user.firstname = firstname
      if (lastname) user.lastname = lastname

      await this.userRepository.save(user)

      const registeredUser = await this.userRepository.findOneBy({ email })

      if (!registeredUser) {
        return this.res.status(422).json({ message: "User account could not be created" })
      }

      const validationLink = `${process.env.CLIENT_APP_URL}/verify-account/${user.validation_signature}`

      const mail = new Mail(
        user.email,
        "Email Verification",
        EmailTemplateService.accountValidationMail(user.username, validationLink),
        []
      )

      await this.mailer.send(mail)

      const { password: _, ...userWithoutPassword } = registeredUser || {}

      return this.res.status(201).json({ message: "User registered successfully", user: userWithoutPassword })
    } catch (error) {
      this.next(error)
    }
  }

  @Post({ path: "/sign-in", middlewares: [rateLimiter] })
  async signIn() {
    try {
      const { email, password } = this.req.body

      if (!email || !password) {
        return this.badRequest("Missing required fields")
      }

      const user = await this.userRepository.findOneBy({ email })

      if (!user || !(user && (await this.bcrypt.compare(password, user.password)))) {
        return this.unauthorized("Invalid credentials")
      }

      const token = this.jwt.sign({ id: user.id }, securityConfig.jwt.secret_key as string, {
        algorithm: securityConfig.jwt.algorithm as string,
        expiresIn: securityConfig.jwt.token_expiration
      })

      const refreshToken = this.jwt.sign({ id: user.id }, securityConfig.jwt.secret_key_refresh as string, {
        algorithm: securityConfig.jwt.algorithm as string,
        expiresIn: securityConfig.jwt.refresh_token_expiration
      })

      await this.userRepository.save(user)

      this.res.cookie("Token", token, {
        sameSite: "Lax",
        httpOnly: true,
        secure: process.env.ENV === "production",
        maxAge: securityConfig.jwt.token_expiration * 1000 * 4,
        partitioned: false
      })

      const base_path = new Config().get("router.base_path")

      this.res.cookie("RefreshToken", refreshToken, {
        path: `${base_path}/auth`,
        sameSite: "Lax",
        httpOnly: true,
        secure: process.env.ENV === "production",
        maxAge: securityConfig.jwt.refresh_token_expiration * 1000 * 4,
        partitioned: false
      })

      const { password: _, ...userWithoutPassword } = user

      return this.res
        .status(200)
        .json({ message: "User authenticated successfully", user: userWithoutPassword, token, refreshToken })
    } catch (error) {
      this.next(error)
    }
  }

  @Get({ path: "/user", middlewares: [isAuthenticated] })
  async getAuthenticatedUser() {
    try {
      const user = this.req.user as User

      if (!user) throw new UnauthorizedException()

      return this.res.status(200).json({
        id: user.id,
        username: user.username,
        firstname: user.firstname,
        lastname: user.lastname,
        email: user.email,
        role: user.role
      })
    } catch (error) {
      this.next(error)
    }
  }

  @Get({ path: "/sign-out" })
  async signOut() {
    try {
      const base_path = new Config().get("router.base_path")
      this.res.clearCookie("Token")
      this.res.clearCookie("RefreshToken", { path: `${base_path}/auth` })
      return this.res.status(200).json({ message: "Unauthenticated successfully" })
    } catch (error) {
      this.next(error)
    }
  }

  @Patch({ path: "/update-account", middlewares: [isAuthenticated] })
  async updateProfile() {
    try {
      const { data }: { data?: Partial<User> } = this.req.body
      const user = this.req.user as User
      if (!user) throw new UnauthorizedException()
      if (data?.id && data.id !== user.id) throw new UnauthorizedException()

      // Copy the allowed fields only, for the signed-in user: never save the request body itself (a client could set
      // role, is_verified, email, or leave the id out and create a user)
      const changes: Partial<User> = { id: user.id, updated_at: new Date() }
      if (data?.username !== undefined) {
        if (!Validator.isUsernameValid(data.username)) throw new ValidationException("Invalid username")
        changes.username = data.username
      }
      if (data?.firstname !== undefined) changes.firstname = data.firstname
      if (data?.lastname !== undefined) changes.lastname = data.lastname
      if (data?.password) {
        if (!Validator.isPasswordValid(data.password)) throw new ValidationException("Password is too weak")
        changes.password = await this.bcrypt.hash(data.password, 10)
      }

      await this.userRepository.save(changes)
      return this.res.status(200).json({ message: "User updated successfully" })
    } catch (error) {
      this.next(error)
    }
  }

  @Get({ path: "/refresh-token" })
  async refreshToken() {
    const securityConfig = new SecurityConfig().getConfig()
    try {
      let refreshToken = this.req.cookies.RefreshToken
      if (!refreshToken) {
        const authHeader = this.req.headers.authorization
        if (authHeader && authHeader.startsWith("Bearer ")) {
          refreshToken = authHeader.substring(7)
        }
      }

      // Verified, its user loaded, and the app's checks applied (app.useAuthChecks: an ended session or a deleted
      // account can't mint new access tokens). null: refused; a 503 (checks unavailable) goes to the error handler
      const authentication = await AccessControl.authenticateRefreshToken(refreshToken, this.req)
      if (!authentication) throw new UnauthorizedException("Invalid refresh token")
      const { user, claims } = authentication

      // The new access token carries the refresh token's own claims (e.g. sessionId)
      const { id: _id, iat: _iat, exp: _exp, ...appClaims } = claims
      const token = await AccessControl.getNewToken(user, appClaims)

      this.res.cookie("Token", token, {
        sameSite: "Lax",
        httpOnly: true,
        secure: process.env.ENV === "production",
        maxAge: securityConfig.jwt.token_expiration * 1000,
        partitioned: false
      })

      const { password: _, ...userWithoutPassword } = user

      return this.res
        .status(200)
        .json({ message: "User authenticated in successfully", user: userWithoutPassword, token, refreshToken })
    } catch (refreshError) {
      // Checks unavailable (503): not a sign-out, the client keeps its session and retries
      if (refreshError instanceof ServiceUnavailableException) return this.next(refreshError)
      return this.res.redirect(securityConfig.auth_routes.sign_out)
    }
  }

  @Get({ path: "/verify-account/:validationSignature" })
  async verifyAccount() {
    try {
      const validation_signature = this.req.params.validationSignature
      if (!validation_signature) return this.badRequest("Missing validation signature")

      const user = await this.userRepository.findOneBy({ validation_signature })

      if (!user) return this.notFound("User not found")

      if (!user.signature_expires_at || user.signature_expires_at < new Date()) {
        return this.res.status(400).json({
          error: "Validation signature expired",
          email: user.email,
          validation_signature
        })
      }

      await this.userRepository.save({
        ...user,
        is_active: 1,
        is_verified: 1,
        updated_at: new Date(),
        validation_signature: null as never,
        signature_expires_at: null as never
      })

      return this.res.status(200).json({ message: "Account verified successfully" })
    } catch (error) {
      this.next(error)
    }
  }

  @Post({ path: "/resend-verification-email" })
  async resendVerificationEmail() {
    try {
      const { validation_signature } = this.req.body

      if (!validation_signature) {
        return this.badRequest("Missing validation signature")
      }

      const user = await this.userRepository.findOneBy({ validation_signature })

      if (!user) return this.notFound("User not found")

      const newValidationSignature = crypto.randomBytes(32).toString("hex")

      await this.userRepository.save({
        ...user,
        validation_signature: newValidationSignature,
        signature_expires_at: new Date(Date.now() + 60 * 60 * 1000)
      })

      const validationLink = `${process.env.CLIENT_APP_URL}/verify-account/${user.validation_signature}`

      const mail = new Mail(
        user.email,
        "Email Verification",
        EmailTemplateService.accountValidationMail(user.username, validationLink),
        []
      )

      await this.mailer.send(mail)

      return this.res.status(200).json({ message: "Verification email sent successfully" })
    } catch (error) {
      this.next(error)
    }
  }

  @Post({ path: "/request-new-password" })
  async requestNewPassword() {
    try {
      const { email } = this.req.body

      if (!email) throw new ValidationException("Missing email")

      const user = await this.userRepository.findOneBy({ email })

      if (!user) throw new NotFoundException("User")

      const existingResetPasswords = await this.resetPasswordRepository.findBy({ user: user.id })

      if (existingResetPasswords.length > 0) {
        for (const existingResetPasswordItem of existingResetPasswords) {
          await this.resetPasswordRepository.delete(existingResetPasswordItem.id)
        }
      }

      const newResetPasswordToken = crypto.randomBytes(32).toString("hex")

      const newResetPassword = new ResetPassword()
      newResetPassword.token = newResetPasswordToken
      newResetPassword.user = user.id
      newResetPassword.requested_at = new Date()
      newResetPassword.expires_at = new Date(Date.now() + 60 * 60 * 1000)

      await this.resetPasswordRepository.save(newResetPassword)

      const resetPasswordLink = `${process.env.CLIENT_APP_URL}/reset-password/${newResetPasswordToken}`

      const mail = new Mail(
        user.email,
        "Reset Password",
        EmailTemplateService.resetPasswordMail(user.username, resetPasswordLink),
        []
      )

      await this.mailer.send(mail)

      return this.res.status(200).json({ message: "Email sent" })
    } catch (error) {
      this.next(error)
    }
  }

  @Post({ path: "/check-reset-password-key" })
  async checkResetPasswordKey() {
    try {
      const { key: token } = this.req.body

      if (!token) throw new ValidationException("Missing reset password token")

      const resetPassword = await this.resetPasswordRepository.findOneBy({ token })

      if (!resetPassword) {
        throw new NotFoundException("Token")
      }

      if (resetPassword.expires_at < new Date()) {
        throw new ValidationException("Token expired")
      }

      return this.res.status(200).json({ message: "Token is valid" })
    } catch (error) {
      this.next(error)
    }
  }

  @Post({ path: "/resend-reset-password-email" })
  async resendResetPasswordEmail() {
    try {
      const { token } = this.req.body

      if (!token) throw new ValidationException("Missing reset token")

      const resetPassword = await this.resetPasswordRepository.findOneBy({ token })

      if (!resetPassword) throw new NotFoundException("Token")

      const user = await resetPassword.getUser()

      const newResetPasswordToken = crypto.randomBytes(32).toString("hex")

      await this.resetPasswordRepository.save({
        ...resetPassword,
        token: newResetPasswordToken,
        requested_at: new Date(),
        expires_at: new Date(Date.now() + 60 * 60 * 1000)
      })

      const resetPasswordLink = `${process.env.CLIENT_APP_URL}/reset-password/${newResetPasswordToken}`

      const mail = new Mail(
        user.email,
        "Reset Password",
        EmailTemplateService.resetPasswordMail(user.username, resetPasswordLink),
        []
      )

      await this.mailer.send(mail)

      return this.res.status(200).json({ message: "Reset password email sent successfully" })
    } catch (error) {
      this.next(error)
    }
  }

  @Post({ path: "/reset-password" })
  async resetPassword() {
    try {
      const { key: token, password, confirmPassword } = this.req.body

      if (!password || !confirmPassword) throw new ValidationException("Missing required fields")

      if (password !== confirmPassword) throw new ValidationException("Passwords do not match")

      const resetPassword = await this.resetPasswordRepository.findOneBy({ token })

      if (!resetPassword) throw new NotFoundException("Token")

      if (resetPassword.expires_at < new Date()) {
        await this.resetPasswordRepository.delete(resetPassword.id)
        throw new ValidationException("Token expired")
      }

      const user = await resetPassword.getUser()

      const hashedNewPassword = await bcrypt.hash(password, 10)

      await this.userRepository.save({
        ...user,
        password: hashedNewPassword
      })

      await this.resetPasswordRepository.delete(resetPassword.id)

      return this.res.status(200).json({ message: "Password reset successfully" })
    } catch (error) {
      this.next(error)
    }
  }

  @Delete({ path: "/delete-account", middlewares: [isAuthenticated] })
  async removeUser() {
    try {
      const user = this.req.user

      if (!user) throw new UnauthorizedException()

      await this.userRepository.delete(user.id)

      this.res.clearCookie("Token")
      const base_path = new Config().get("router.base_path")
      this.res.clearCookie("RefreshToken", { path: `${base_path}/auth` })

      return this.res.status(200).json({ message: "User deleted successfully" })
    } catch (error) {
      this.next(error)
    }
  }
}
