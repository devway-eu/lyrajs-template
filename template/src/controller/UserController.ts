import {
  AccessControl,
  Controller,
  Delete,
  Get,
  isAuthenticated,
  Patch,
  Post,
  Route,
  UnauthorizedException,
  ValidationException,
  Validator
} from "@lyra-js/core"

import { User } from "@entity/User"

@Route({ path: "/user", middlewares: [isAuthenticated] })
export class UserController extends Controller {
  @Get({ path: "/" })
  async list(): Promise<void> {
    try {
      const users = (await this.userRepository.findAll()).map((user: User) => {
        const { password: _password, ...userWithoutPassword } = user
        return userWithoutPassword
      })
      return this.res.status(200).json({ message: "Users fetched successfully", users })
    } catch (error) {
      return this.next(error)
    }
  }

  @Get({ path: "/:user", resolve: { user: User } })
  async read(user: User) {
    try {
      const { password: _password, ...userWithoutPassword } = user
      return this.res.status(200).json({ message: "User fetched successfully", user: userWithoutPassword })
    } catch (error) {
      return this.next(error)
    }
  }

  @Post({ path: "/" })
  async create() {
    try {
      const { data }: { data?: Partial<User> } = this.req.body

      if (!data?.email || !data.password || !data.firstname || !data.lastname || !data.username) {
        throw new ValidationException("All fields are required.")
      }

      if (!Validator.isUsernameValid(data.username)) {
        throw new ValidationException("Username to short (min 2 characters, only alphabetical characters and underscores )")
      }

      if (!Validator.isEmailValid(data.email)) {
        throw new ValidationException("Invalid email format.")
      }

      if (!Validator.isPasswordValid(data.password)) {
        throw new ValidationException(
          "Password is to weak. I must be 10 characters long, including at least 1 lowercase, 1 uppercase, 1 number and 1 special character."
        )
      }

      const isEmailUsed = await this.userRepository.findOneBy({ email: data.email })

      if (isEmailUsed) {
        throw new ValidationException("Email already in use")
      }

      // Copy the allowed fields only: never save the request body itself (a client could set role, is_verified...)
      const user = new User()
      user.username = data.username
      user.firstname = data.firstname
      user.lastname = data.lastname
      user.email = data.email
      user.password = await this.bcrypt.hash(data.password, 10)
      user.role = "ROLE_USER"

      await this.userRepository.save(user)
      return this.res.status(201).json({ message: "User created successfully" })
    } catch (error) {
      return this.next(error)
    }
  }

  @Patch({ path: "/:user", resolve: { user: User } })
  async update(user: User) {
    try {
      const { data }: { data?: Partial<User> } = this.req.body
      if (!user) return this.res.status(404).json({ message: "User not found" })
      const canManage = AccessControl.hasRoleHigherThan(this.req.user, user.role)
      if (!AccessControl.isOwner(this.req.user, user.id) && !canManage) throw new UnauthorizedException()

      // Copy the allowed fields only: never save the request body itself (a client could set role, is_verified,
      // id...). Email and password have their own flows (verification, current password).
      const changes: Partial<User> = { id: user.id, updated_at: new Date() }
      if (data?.username !== undefined) {
        if (!Validator.isUsernameValid(data.username)) throw new ValidationException("Invalid username")
        changes.username = data.username
      }
      if (data?.firstname !== undefined) changes.firstname = data.firstname
      if (data?.lastname !== undefined) changes.lastname = data.lastname

      // The role: only by a user whose role is higher than this user's, and never above its own
      if (data?.role !== undefined && canManage && AccessControl.hasRole(this.req.user, data.role)) {
        changes.role = data.role
      }

      await this.userRepository.save(changes)
      return this.res.status(200).json({ message: "Users updated successfully" })
    } catch (error) {
      return this.next(error)
    }
  }

  @Delete({ path: "/:id" })
  async delete() {
    try {
      const { id } = this.req.params
      const user = await this.userRepository.find(id)
      if (!user) return this.res.status(404).json({ message: "User not found" })
      if (!AccessControl.isOwner(this.req.user, user.id) && !AccessControl.hasRoleHigherThan(this.req.user, user.role))
        throw new UnauthorizedException()
      if (!user?.id) this.res.status(400).json({ message: "Invalid user id" })
      if (user?.id && id) await this.userRepository.delete(id)
      return this.res.status(200).json({ message: "User deleted successfully" })
    } catch (error) {
      return this.next(error)
    }
  }
}
